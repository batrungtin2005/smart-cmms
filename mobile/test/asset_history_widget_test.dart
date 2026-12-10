import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:smart_cmms_mobile/core/network/api_client.dart';
import 'package:smart_cmms_mobile/features/assets/data/asset_history_codec.dart';
import 'package:smart_cmms_mobile/features/assets/domain/asset_details.dart';
import 'package:smart_cmms_mobile/features/assets/domain/asset_history.dart';
import 'package:smart_cmms_mobile/features/assets/presentation/asset_history_section.dart';
import 'support/asset_fixtures.dart';
import 'support/asset_history_fixtures.dart';
import 'support/widget_actions.dart';

void main() {
  late FakeAssetRepository repo;
  late int expired;
  setUp(() {
    repo = FakeAssetRepository();
    expired = 0;
  });

  AssetMaintenanceHistory history({int count = 2, bool cached = false}) {
    final h = decodeAssetHistory(historyJson(count: count), assetId);
    return AssetMaintenanceHistory(
        assetId: assetId,
        timeline: h.timeline,
        metrics: h.metrics,
        loadedAt: DateTime(2026, 12, 10, 8, 30),
        fromLocalCache: cached);
  }

  Future<void> mount(WidgetTester tester,
      {bool settle = true, double scale = 1}) async {
    await tester.pumpWidget(MaterialApp(
        builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context)
                .copyWith(textScaler: TextScaler.linear(scale)),
            child: child!),
        home: Scaffold(
            body: SingleChildScrollView(
                child: AssetHistorySection(
                    repository: repo,
                    assetId: assetId,
                    onSessionExpired: () async {
                      expired++;
                    })))));
    if (settle) {
      await tester.pumpAndSettle();
    } else {
      await tester.pump();
    }
  }

  Future<void> refresh(WidgetTester tester, {bool settle = true}) =>
      tapVisible(tester, find.byTooltip('Tải lại lịch sử'), settle: settle);

  testWidgets(
      'Initial loading disables refresh and does not invent an empty history',
      (tester) async {
    final pending = Completer<AssetMaintenanceHistory>();
    repo.pendingHistory = pending.future;
    await mount(tester, settle: false);
    expect(find.text('Đang tải lịch sử bảo trì…'), findsOneWidget);
    expect(find.text('Thiết bị chưa có lịch sử bảo trì.'), findsNothing);
    expect(
        tester
            .widget<IconButton>(find.byWidgetPredicate(
                (w) => w is IconButton && w.tooltip == 'Tải lại lịch sử'))
            .onPressed,
        isNull);
    expect(repo.historyCalls, 1);
    pending.complete(history());
    await tester.pumpAndSettle();
    expect(find.text('Tổng cộng 2 sự kiện'), findsOneWidget);
    expect(repo.historyRefreshFlags, [false]);
  });
  testWidgets('Empty history distinguishes absent MTTR from zero repair hours',
      (tester) async {
    repo.historyResult = history(count: 0);
    await mount(tester);
    expect(find.text('Thiết bị chưa có lịch sử bảo trì.'), findsOneWidget);
    expect(find.text('MTTR: Chưa có dữ liệu'), findsOneWidget);
    expect(find.text('Tổng giờ sửa: 0,00 giờ'), findsOneWidget);
    expect(find.byType(ExpansionTile), findsNothing);
    expect(find.textContaining('Xem thêm lịch sử'), findsNothing);
  });
  testWidgets(
      'Expanded maintenance shows actor, work order, cause, hours and replaced parts',
      (tester) async {
    repo.historyResult = history(count: 1);
    await mount(tester);
    await tapVisible(tester, find.text('Bảo trì lần 1'));
    for (final text in [
      'Thực hiện: Kỹ thuật viên bảo trì',
      'Phiếu công việc: WO-HISTORY-0',
      'Mô tả: Kiểm tra máy',
      'Nguyên nhân: Vòng bi mòn',
      'Cách xử lý: Đã thay vòng bi',
      'Giờ sửa thực tế: 2,50 giờ',
      'Giờ dừng máy: 3,25 giờ',
      'Vòng bi (PART-001): Số lượng 2'
    ]) {
      expect(find.text(text), findsOneWidget);
    }
    expect(find.text('MTTR: 2,50 giờ'), findsOneWidget);
  });
  testWidgets(
      'Sparse entries omit optional labels and use a readable unknown event type',
      (tester) async {
    repo.historyResult = AssetMaintenanceHistory(
        assetId: assetId,
        timeline: [
          MaintenanceEntry(
              id: 'minimal',
              title: 'Nhật ký nhập cũ',
              eventType: 'LEGACY_EVENT',
              createdAt: DateTime(2026, 12, 10, 9))
        ],
        metrics: const MaintenanceMetrics(
            totalFailures: 0, totalDowntimeHours: 0, totalRepairHours: 0),
        loadedAt: DateTime(2026, 12, 10));
    await mount(tester);
    await tapVisible(tester, find.text('Nhật ký nhập cũ'));
    expect(find.textContaining('Bảo trì · 10/12/2026 09:00'), findsOneWidget);
    expect(find.textContaining('Thực hiện:'), findsNothing);
    expect(find.textContaining('Phiếu công việc:'), findsNothing);
    expect(find.text('Phụ tùng đã thay'), findsNothing);
    expect(find.textContaining('null'), findsNothing);
  });
  testWidgets('Offline history is labelled with its stored time',
      (tester) async {
    repo.historyResult = history(cached: true);
    await mount(tester);
    expect(find.text('Lịch sử đã lưu trên máy'), findsOneWidget);
    expect(find.text('Tải về lúc: 10/12/2026 08:30'), findsOneWidget);
    expect(find.text('Tổng cộng 2 sự kiện'), findsOneWidget);
  });
  testWidgets(
      'Show more reveals 23 events in order without more backend requests',
      (tester) async {
    repo.historyResult = history(count: 23);
    await mount(tester);
    expect(find.text('Bảo trì lần 23'), findsOneWidget);
    expect(find.text('Bảo trì lần 13'), findsNothing);
    await tapVisible(tester, find.text('Xem thêm lịch sử (10/23)'));
    expect(find.text('Bảo trì lần 13'), findsOneWidget);
    expect(find.text('Bảo trì lần 1'), findsNothing);
    await tapVisible(tester, find.text('Xem thêm lịch sử (20/23)'));
    expect(find.text('Bảo trì lần 1'), findsOneWidget);
    expect(find.textContaining('Xem thêm lịch sử'), findsNothing);
    expect(repo.historyCalls, 1);
    expect(repo.historyAssetIds, [assetId]);
  });
  testWidgets(
      'Refresh keeps existing content while pending and replaces it with the fresh response',
      (tester) async {
    repo.historyResult = history(count: 3);
    await mount(tester);
    final pending = Completer<AssetMaintenanceHistory>();
    repo.pendingHistory = pending.future;
    await refresh(tester, settle: false);
    expect(find.text('Tổng cộng 3 sự kiện'), findsOneWidget);
    expect(find.text('Đang tải lịch sử bảo trì…'), findsOneWidget);
    pending.complete(history(count: 1));
    await tester.pumpAndSettle();
    expect(find.text('Tổng cộng 1 sự kiện'), findsOneWidget);
    expect(find.text('Bảo trì lần 3'), findsNothing);
    expect(repo.historyRefreshFlags, [false, true]);
  });
  testWidgets('Repeated refresh taps create just one in-flight request',
      (tester) async {
    repo.historyResult = history();
    await mount(tester);
    final pending = Completer<AssetMaintenanceHistory>();
    repo.pendingHistory = pending.future;
    await tester.tap(find.byTooltip('Tải lại lịch sử'));
    await tester.tap(find.byTooltip('Tải lại lịch sử'));
    await tester.pump();
    expect(repo.historyCalls, 2);
    expect(
        tester
            .widget<IconButton>(find.byWidgetPredicate(
                (w) => w is IconButton && w.tooltip == 'Tải lại lịch sử'))
            .onPressed,
        isNull);
    pending.complete(history());
    await tester.pumpAndSettle();
    expect(repo.historyCalls, 2);
  });
  testWidgets(
      'Refresh 503 keeps old history with a warning and can retry without rescanning',
      (tester) async {
    repo.historyResult = history(count: 3);
    await mount(tester);
    repo.historyError =
        const ApiException('Máy chủ tạm thời chưa sẵn sàng', statusCode: 503);
    await refresh(tester);
    expect(find.text('Đang hiển thị lịch sử đã tải trước đó.'), findsOneWidget);
    expect(find.text('Bảo trì lần 3'), findsOneWidget);
    repo.historyError = null;
    repo.historyResult = history(count: 1);
    await tapVisible(tester, find.text('Thử lại lịch sử'));
    expect(find.text('Bảo trì lần 3'), findsNothing);
    expect(find.text('Máy chủ tạm thời chưa sẵn sàng'), findsNothing);
    expect(repo.historyRefreshFlags, [false, true, true]);
    expect(repo.calls, 0);
  });
  testWidgets('Initial network failure offers Retry without fabricated metrics',
      (tester) async {
    repo.historyError =
        const ApiException('Không có kết nối', isConnectionFailure: true);
    await mount(tester);
    expect(find.text('Không có kết nối'), findsOneWidget);
    expect(find.textContaining('MTTR:'), findsNothing);
    repo.historyError = null;
    repo.historyResult = history();
    await tapVisible(tester, find.text('Thử lại lịch sử'));
    expect(find.text('Tổng cộng 2 sự kiện'), findsOneWidget);
    expect(repo.historyRefreshFlags, [false, true]);
  });
  testWidgets(
      'Unexpected failures show a readable message without internal diagnostics',
      (tester) async {
    repo.historyError = StateError('private diagnostic');
    await mount(tester);
    expect(find.text('Không thể tải lịch sử bảo trì. Hãy thử lại.'),
        findsOneWidget);
    expect(find.textContaining('private diagnostic'), findsNothing);
    expect(tester.takeException(), isNull);
  });
  for (final status in [401, 403, 404]) {
    testWidgets(
        'Refresh $status clears protected history and only 401 expires the session',
        (tester) async {
      repo.historyResult = history();
      await mount(tester);
      repo.historyError =
          ApiException('Không thể đọc lịch sử ($status)', statusCode: status);
      await refresh(tester);
      expect(find.textContaining('Tổng cộng'), findsNothing);
      expect(find.text('Bảo trì lần 2'), findsNothing);
      expect(find.textContaining('MTTR:'), findsNothing);
      expect(find.text('Đang hiển thị lịch sử đã tải trước đó.'), findsNothing);
      expect(expired, status == 401 ? 1 : 0);
      if (status != 401) {
        repo.historyError = null;
        await tapVisible(tester, find.text('Thử lại lịch sử'));
        expect(find.text('Tổng cộng 2 sự kiện'), findsOneWidget);
        expect(expired, 0);
      }
    });
  }
  for (final denied in [false, true]) {
    testWidgets(
        'Leaving history ignores a late ${denied ? '401' : 'success'} response',
        (tester) async {
      final pending = Completer<AssetMaintenanceHistory>();
      repo.pendingHistory = pending.future;
      await mount(tester, settle: false);
      await tester.pumpWidget(const SizedBox());
      if (denied) {
        pending.completeError(
            const ApiException('Expired old screen', statusCode: 401));
      } else {
        pending.complete(history());
      }
      await tester.pumpAndSettle();
      expect(expired, 0);
      expect(tester.takeException(), isNull);
    });
  }
  testWidgets('History and expanded parts fit a small phone with enlarged text',
      (tester) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    repo.historyResult = history(count: 1);
    await mount(tester, scale: 1.5);
    await tapVisible(tester, find.text('Bảo trì lần 1'));
    await tester.ensureVisible(find.text('Vòng bi (PART-001): Số lượng 2'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });
}
