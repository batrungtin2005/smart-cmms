import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:smart_cmms_mobile/core/network/api_client.dart';
import 'package:smart_cmms_mobile/features/assets/domain/asset_details.dart';
import 'package:smart_cmms_mobile/features/assets/presentation/asset_details_view.dart';
import 'package:smart_cmms_mobile/features/assets/presentation/asset_lookup_page.dart';
import 'package:smart_cmms_mobile/features/assets/presentation/qr_camera_view.dart';

import 'support/asset_fixtures.dart';
import 'support/widget_evidence.dart';

enum _CameraKind { ready, denied, failed }

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(prepareWidgetEvidence);
  late FakeAssetRepository repository;
  late ValueChanged<String> onScan;
  late int closeCalls, expiredCalls;
  final field = find.byKey(const ValueKey('asset_code'));

  setUp(() {
    repository = FakeAssetRepository();
    closeCalls = 0;
    expiredCalls = 0;
  });

  Future<void> open(WidgetTester tester,
      {_CameraKind camera = _CameraKind.ready}) async {
    await tester.pumpWidget(RepaintBoundary(
      key: widgetEvidenceKey,
      child: MaterialApp(
        theme: ThemeData(
          colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF2563EB)),
          useMaterial3: true,
        ),
        home: AssetLookupPage(
          repository: repository,
          onClose: () => closeCalls++,
          onSessionExpired: () async => expiredCalls++,
          cameraBuilder: (context, callback) {
            onScan = callback;
            return camera == _CameraKind.ready
                ? const ColoredBox(
                    color: Colors.black12,
                    child: Center(child: Text('Camera mô phỏng (widget test)')))
                : CameraFailureView(
                    permissionDenied: camera == _CameraKind.denied,
                    onRetry: () {});
          },
        ),
      ),
    ));
    await tester.pumpAndSettle();
  }

  Future<void> tapText(WidgetTester tester, String text,
      {bool settle = true}) async {
    final control = find.text(text);
    await tester.ensureVisible(control);
    await tester.pumpAndSettle();
    await tester.tap(control);
    if (settle) {
      await tester.pumpAndSettle();
    } else {
      await tester.pump();
    }
  }

  Future<void> manual(WidgetTester tester, [String code = 'AST-001']) async {
    await tapText(tester, 'Nhập mã thủ công');
    await tester.enterText(field, code);
  }

  void phone(WidgetTester tester, {bool largeText = false}) {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    if (largeText) {
      tester.platformDispatcher.textScaleFactorTestValue = 1.5;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    }
  }

  testWidgets('Empty manual search shows validation without a repository call',
      (tester) async {
    await open(tester);
    await manual(tester, '');
    await tapText(tester, 'Tra cứu');
    expect(find.textContaining('Mã không hợp lệ.'), findsOneWidget);
    expect(repository.calls, 0);
    expect(find.byType(AssetDetailsView), findsNothing);
  });

  testWidgets('Keyboard Search rejects an invalid manual prefix',
      (tester) async {
    phone(tester);
    await open(tester);
    await manual(tester, 'DEVICE-001');
    await tester.testTextInput.receiveAction(TextInputAction.search);
    await tester.pumpAndSettle();
    expect(find.textContaining('Mã không hợp lệ.'), findsOneWidget);
    expect(repository.calls, 0);
    expect(find.text('Thử lại'), findsOneWidget);
    await captureWidgetEvidence(tester, 'lookup-manual-validation');
  });

  testWidgets('Manual input trims whitespace and normalizes code before lookup',
      (tester) async {
    await open(tester);
    await manual(tester, '  ast-001  ');
    await tapText(tester, 'Tra cứu');
    expect(repository.lastIdentifier?.code, 'AST-001');
    expect(repository.lastIdentifier?.expectedId, isNull);
    expect(find.byType(AssetDetailsView), findsOneWidget);
    expect(find.text(demoAsset.name), findsOneWidget);
  });

  testWidgets('A foreign JSON QR is rejected before inspecting any asset',
      (tester) async {
    await open(tester);
    onScan(qrPayload.replaceFirst('SMART_CMMS', 'OTHER_APP'));
    await tester.pumpAndSettle();
    expect(repository.calls, 0);
    expect(find.byKey(const ValueKey('asset_error')), findsOneWidget);
    expect(find.text('Quét lại'), findsOneWidget);
  });

  testWidgets(
      'An invalid frame blocks following frames until explicit Scan again',
      (tester) async {
    await open(tester);
    onScan('unrelated-label');
    onScan(qrPayload);
    await tester.pumpAndSettle();
    expect(repository.calls, 0);
    expect(find.textContaining('Mã không hợp lệ.'), findsOneWidget);
    await tapText(tester, 'Quét lại');
    onScan(qrPayload);
    await tester.pumpAndSettle();
    expect(repository.calls, 1);
    expect(repository.lastIdentifier?.expectedId, assetId);
    expect(find.byType(AssetDetailsView), findsOneWidget);
  });

  testWidgets('Pending manual search locks the field, search and camera switch',
      (tester) async {
    final pending = Completer<AssetDetails>();
    repository.pending = pending.future;
    await open(tester);
    await manual(tester);
    await tapText(tester, 'Tra cứu', settle: false);
    expect(tester.widget<TextField>(field).enabled, isFalse);
    expect(tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
        isNull);
    expect(
        tester
            .widget<TextButton>(
                find.widgetWithText(TextButton, 'Quét bằng camera'))
            .onPressed,
        isNull);
    expect(find.text('Đang tra cứu thiết bị…'), findsOneWidget);
    expect(repository.calls, 1);
    pending.complete(demoAsset);
    await tester.pumpAndSettle();
    expect(find.byType(AssetDetailsView), findsOneWidget);
  });

  testWidgets('A different QR frame cannot replace an in-flight lookup',
      (tester) async {
    final pending = Completer<AssetDetails>();
    repository.pending = pending.future;
    await open(tester);
    onScan(qrPayload);
    onScan('AST-002');
    await tester.pump();
    expect(repository.calls, 1);
    expect(repository.lastIdentifier?.code, 'AST-001');
    expect(repository.lastIdentifier?.expectedId, assetId);
    expect(find.text('Camera mô phỏng (widget test)'), findsNothing);
    pending.complete(demoAsset);
    await tester.pumpAndSettle();
    expect(find.text(demoAsset.name), findsOneWidget);
  });

  testWidgets(
      'Manual retry keeps the code and only resubmits on explicit search',
      (tester) async {
    repository.error =
        const ApiException('Không tìm thấy thiết bị.', statusCode: 404);
    await open(tester);
    await manual(tester);
    await tapText(tester, 'Tra cứu');
    expect(repository.calls, 1);
    repository.error = null;
    await tapText(tester, 'Thử lại');
    expect(tester.widget<TextField>(field).controller!.text, 'AST-001');
    expect(find.byKey(const ValueKey('asset_error')), findsNothing);
    expect(repository.calls, 1);
    await tapText(tester, 'Tra cứu');
    expect(repository.calls, 2);
    expect(find.byType(AssetDetailsView), findsOneWidget);
  });

  testWidgets('Switching from manual validation error restores the scanner',
      (tester) async {
    await open(tester);
    await manual(tester, 'invalid');
    await tapText(tester, 'Tra cứu');
    await tapText(tester, 'Quét bằng camera');
    expect(find.text('Camera mô phỏng (widget test)'), findsOneWidget);
    expect(find.byKey(const ValueKey('asset_error')), findsNothing);
    expect(repository.calls, 0);
    onScan(qrPayload);
    await tester.pumpAndSettle();
    expect(find.byType(AssetDetailsView), findsOneWidget);
  });

  testWidgets('Camera startup failure retains a usable manual fallback',
      (tester) async {
    await open(tester, camera: _CameraKind.failed);
    expect(find.text('Không mở được camera'), findsOneWidget);
    await manual(tester);
    await tapText(tester, 'Tra cứu');
    expect(repository.calls, 1);
    expect(find.byType(AssetDetailsView), findsOneWidget);
  });

  final errors = <String, ApiException>{
    'permission': const ApiException('Bạn không có quyền xem thiết bị này.',
        statusCode: 403),
    'server':
        const ApiException('Dịch vụ tra cứu tạm gián đoạn.', statusCode: 503),
    'connection': const ApiException('Không kết nối được máy chủ.',
        isConnectionFailure: true),
  };
  for (final entry in errors.entries) {
    testWidgets(
        '${entry.key} failure remains recoverable without expiring login',
        (tester) async {
      repository.error = entry.value;
      await open(tester);
      await manual(tester);
      await tapText(tester, 'Tra cứu');
      expect(find.text(entry.value.message), findsOneWidget);
      expect(expiredCalls, 0);
      expect(find.byType(AssetDetailsView), findsNothing);
      repository.error = null;
      await tester.enterText(field, 'ast-001');
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('asset_error')), findsNothing);
      await tapText(tester, 'Tra cứu');
      expect(find.byType(AssetDetailsView), findsOneWidget);
    });
  }

  testWidgets('Unexpected lookup errors do not expose repository internals',
      (tester) async {
    repository.error = StateError('PRIVATE_DATABASE_ERROR');
    await open(tester);
    await manual(tester);
    await tapText(tester, 'Tra cứu');
    expect(find.text('Không thể tra cứu tài sản. Vui lòng thử lại.'),
        findsOneWidget);
    expect(find.textContaining('PRIVATE_DATABASE_ERROR'), findsNothing);
    expect(expiredCalls, 0);
  });

  testWidgets('Repeated frames trigger one session-expired callback for a 401',
      (tester) async {
    repository.error = const ApiException('Phiên đã hết hạn.', statusCode: 401);
    await open(tester);
    onScan(qrPayload);
    onScan(qrPayload);
    await tester.pumpAndSettle();
    expect(repository.calls, 1);
    expect(expiredCalls, 1);
    expect(find.byType(AssetDetailsView), findsNothing);
    expect(find.text('Camera mô phỏng (widget test)'), findsNothing);
  });

  testWidgets(
      'Back from manual detail clears the old code before another lookup',
      (tester) async {
    await open(tester);
    await manual(tester);
    await tapText(tester, 'Tra cứu');
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(tester.widget<TextField>(field).controller!.text, isEmpty);
    expect(find.byType(AssetDetailsView), findsNothing);
    expect(closeCalls, 0);
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(closeCalls, 1);
  });

  for (final expired in [false, true]) {
    testWidgets(
        'Disposed lookup ignores late ${expired ? '401' : 'success'} response',
        (tester) async {
      final pending = Completer<AssetDetails>();
      repository.pending = pending.future;
      await open(tester);
      onScan(qrPayload);
      await tester.pump();
      await tester.pumpWidget(const SizedBox.shrink());
      if (expired) {
        pending.completeError(
            const ApiException('Late expired response', statusCode: 401));
      } else {
        pending.complete(demoAsset);
      }
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(expiredCalls, 0);
      expect(repository.historyCalls, 0);
      expect(find.byType(AssetDetailsView), findsNothing);
    });
  }

  testWidgets('Small screen, keyboard and large text allow manual validation',
      (tester) async {
    phone(tester, largeText: true);
    tester.view.viewInsets = const FakeViewPadding(bottom: 280);
    addTearDown(tester.view.resetViewInsets);
    await open(tester);
    await manual(tester, '');
    await tapText(tester, 'Tra cứu');
    expect(find.textContaining('Mã không hợp lệ.'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.enterText(field, 'AST-001');
    await tapText(tester, 'Tra cứu');
    expect(find.byType(AssetDetailsView), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Permission guidance stays scrollable at 150 percent text size',
      (tester) async {
    phone(tester, largeText: true);
    await open(tester, camera: _CameraKind.denied);
    expect(tester.takeException(), isNull);
    final retry = find.text('Thử lại camera');
    await tester.ensureVisible(retry);
    await tester.pumpAndSettle();
    expect(retry.hitTestable(), findsOneWidget);
    await captureWidgetEvidence(tester, 'lookup-camera-permission-large-text');
    await tapText(tester, 'Nhập mã thủ công');
    expect(field, findsOneWidget);
    expect(tester.takeException(), isNull);
    expect(repository.calls, 0);
  });
}
