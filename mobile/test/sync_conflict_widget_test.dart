import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:smart_cmms_mobile/core/local/local_operation.dart';
import 'package:smart_cmms_mobile/core/network/api_client.dart';
import 'package:smart_cmms_mobile/features/work_orders/domain/work_order.dart';
import 'package:smart_cmms_mobile/features/work_orders/presentation/sync_queue_page.dart';
import 'support/auth_fixtures.dart';
import 'support/sync_widget_fixtures.dart';
import 'support/widget_actions.dart';
import 'support/work_order_fixtures.dart';

const _a = '11111111-2222-4333-8444-555555555555';
const _b = '22222222-2222-4333-8444-555555555555';
const _c = '33333333-2222-4333-8444-555555555555';
const _otherWork = 'dddddddd-2222-4333-8444-555555555555';

void main() {
  late SyncWidgetRepository repo;
  late int expired;
  setUp(() {
    repo = SyncWidgetRepository();
    expired = 0;
  });
  tearDown(() async {
    await repo.events.close();
    await repo.connections.close();
  });

  LocalOperation operation(
          {String uuid = _a,
          String work = workId,
          String status = 'CONFLICT',
          bool retryable = false,
          bool resolved = false,
          String code = 'HTTP_409',
          String? error = 'Work Order changed; reload detail',
          Map<String, dynamic> payload = const {}}) =>
      LocalOperation(
          uuid: uuid,
          type: 'PAUSE_WORK_ORDER',
          targetId: work,
          status: status,
          retryable: retryable,
          resolved: resolved,
          createdAt: DateTime.utc(2026, 12, 10),
          error: error,
          result: {
            'code': code
          },
          envelope: {
            'operationUuid': uuid
          },
          payload: {
            'workOrderCode': work == workId ? 'WO-QUEUE-A' : 'WO-QUEUE-B',
            'reason': 'Chờ vật tư',
            'solution': 'Báo cáo cần giữ',
            ...payload
          });
  Future<void> mount(WidgetTester tester,
      {bool settle = true, double scale = 1}) async {
    await tester.pumpWidget(MaterialApp(
        builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context)
                .copyWith(textScaler: TextScaler.linear(scale)),
            child: child!),
        home: SyncQueuePage(
            local: repo,
            userId: technician.id,
            onClose: () {},
            onSessionExpired: () async {
              expired++;
            })));
    if (settle) {
      await tester.pumpAndSettle();
    } else {
      await tester.pump();
    }
    addTearDown(() async {
      await tester.pumpWidget(const SizedBox());
    });
  }

  Finder actionIn(Finder card, String label) => find.descendant(
      of: card, matching: find.widgetWithText(TextButton, label));
  Future<void> ask(WidgetTester tester, String action,
      {String uuid = _a}) async {
    final card = await operationCard(tester, uuid);
    await tapVisible(
        tester,
        actionIn(card,
            action == 'Retry' ? 'Thử lại (Retry)' : 'Hủy thao tác (Discard)'));
  }

  Future<void> confirm(WidgetTester tester, String action,
          {bool settle = true}) =>
      tapVisible(
          tester,
          find.widgetWithText(
              FilledButton, action == 'Retry' ? 'Thử lại' : 'Hủy thao tác'),
          settle: settle);

  testWidgets(
      'Pending queue read shows loading rather than a false empty state',
      (tester) async {
    final pending = Completer<List<LocalOperation>>();
    repo.readHook = (_) => pending.future;
    await mount(tester, settle: false);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    expect(find.text('Chưa có thao tác chờ đồng bộ.'), findsNothing);
    pending.complete([operation()]);
    await tester.pumpAndSettle();
    expect(find.text('Xung đột, cần kiểm tra'), findsOneWidget);
    expect(repo.readUsers, [technician.id]);
  });
  testWidgets(
      'A queue read failure can reload from the toolbar without sending operations',
      (tester) async {
    repo.readHook =
        (_) async => throw StateError('private database diagnostic');
    await mount(tester);
    expect(find.text('Không đọc được hàng đợi trên máy. Hãy thử tải lại.'),
        findsOneWidget);
    expect(find.textContaining('private database diagnostic'), findsNothing);
    repo.readHook = null;
    repo.items = [operation()];
    await tapVisible(tester, find.byTooltip('Cập nhật hàng đợi'));
    expect(find.text('Xung đột, cần kiểm tra'), findsOneWidget);
    expect(repo.calls, 0);
    expect(repo.retries, 0);
    expect(repo.resolutions, 0);
  });
  testWidgets('Empty queue has no per-operation Retry or Discard actions',
      (tester) async {
    await mount(tester);
    expect(find.text('Chưa có thao tác chờ đồng bộ.'), findsOneWidget);
    expect(find.text('Thử lại (Retry)'), findsNothing);
    expect(find.text('Hủy thao tác (Discard)'), findsNothing);
  });
  testWidgets('Unavailable Sync API disables all writes including Discard',
      (tester) async {
    repo.available = false;
    repo.items = [operation()];
    await mount(tester);
    expect(find.text('Thử lại (Retry)'), findsNothing);
    final card = await operationCard(tester, _a);
    expect(
        tester
            .widget<TextButton>(actionIn(card, 'Hủy thao tác (Discard)'))
            .onPressed,
        isNull);
    expect(
        tester
            .widget<FilledButton>(find
                .ancestor(
                    of: find.text('Đồng bộ ngay'),
                    matching: find.byWidgetPredicate((w) => w is FilledButton))
                .first)
            .onPressed,
        isNull);
    expect(repo.resolutions, 0);
  });
  testWidgets('A generic 409 is not mislabelled as insufficient stock',
      (tester) async {
    repo.items = [operation()];
    await mount(tester);
    expect(find.text('Thao tác chưa được máy chủ chấp nhận'), findsOneWidget);
    expect(find.text('Cần kiểm tra vật tư và tồn kho'), findsNothing);
    expect(find.text('Work Order changed; reload detail'), findsOneWidget);
  });
  testWidgets('Missing stock snapshots do not invent current stock quantities',
      (tester) async {
    repo.items = [
      operation(error: 'Part is inactive or stock is insufficient', payload: {
        'partLabels': [
          {'name': 'Vòng bi', 'code': 'PART-001', 'quantity': 3, 'unit': 'Cái'}
        ]
      })
    ];
    await mount(tester);
    expect(find.text('Cần kiểm tra vật tư và tồn kho'), findsOneWidget);
    expect(find.textContaining('Yêu cầu: 3 Cái'), findsOneWidget);
    expect(find.textContaining('Tồn khi chọn:'), findsNothing);
  });
  for (final code in ['IDEMPOTENCY_KEY_REUSED', 'HTTP_400']) {
    testWidgets(
        '$code offers review/Discard without enabling a new retry intent',
        (tester) async {
      repo.items = [
        operation(
            code: code, status: code == 'HTTP_400' ? 'FAILED' : 'CONFLICT')
      ];
      await mount(tester);
      final card = await operationCard(tester, _a);
      expect(
          tester
              .widget<TextButton>(actionIn(card, 'Thử lại (Retry)'))
              .onPressed,
          isNull);
      expect(
          tester
              .widget<TextButton>(actionIn(card, 'Hủy thao tác (Discard)'))
              .onPressed,
          isNotNull);
    });
  }
  testWidgets(
      'Unknown outcome in a work order blocks Discard of its terminal sibling',
      (tester) async {
    repo.items = [
      operation(),
      operation(uuid: _b, status: 'FAILED', retryable: true)
    ];
    await mount(tester);
    expect(find.text('Hủy thao tác (Discard)'), findsNothing);
    final first = await operationCard(tester, _a);
    expect(
        tester.widget<TextButton>(actionIn(first, 'Thử lại (Retry)')).onPressed,
        isNull);
    final unknown = await operationCard(tester, _b);
    expect(
        tester
            .widget<TextButton>(actionIn(unknown, 'Thử lại (Retry)'))
            .onPressed,
        isNotNull);
  });
  testWidgets(
      'Independent work orders allow retry of the selected UUID and account only',
      (tester) async {
    repo.items = [operation(), operation(uuid: _b, work: _otherWork)];
    await mount(tester);
    await ask(tester, 'Retry', uuid: _b);
    await confirm(tester, 'Retry');
    expect(repo.retryRequests, [(user: technician.id, uuid: _b)]);
    expect(repo.resolutionRequests, isEmpty);
    expect(repo.items.first.resolved, false);
  });
  testWidgets(
      'Discard confirms the full chain, sends a work-order ID, and leaves other work intact',
      (tester) async {
    repo.items = [
      operation(),
      operation(uuid: _b, code: 'DEPENDENCY_FAILED'),
      operation(uuid: _c, work: _otherWork)
    ];
    await mount(tester);
    await ask(tester, 'Discard');
    expect(find.textContaining('gồm thao tác phụ thuộc'), findsOneWidget);
    expect(repo.resolutions, 0);
    await confirm(tester, 'Discard');
    expect(repo.resolutionRequests, [(user: technician.id, id: workId)]);
    expect(
        repo.items.where((o) => o.targetId == workId).every((o) => o.resolved),
        true);
    expect(repo.items.last.resolved, false);
    final card = await operationCard(tester, _a);
    expect(
        find.descendant(
            of: card, matching: find.textContaining('Báo cáo cần giữ')),
        findsOneWidget);
    expect(actionIn(card, 'Thử lại (Retry)'), findsNothing);
    expect(actionIn(card, 'Hủy thao tác (Discard)'), findsNothing);
  });
  testWidgets(
      'Cancelling Discard keeps the original UUID, report and unresolved state',
      (tester) async {
    repo.items = [operation()];
    await mount(tester);
    await ask(tester, 'Discard');
    await tapVisible(tester, find.text('Giữ lại'));
    expect(repo.resolutions, 0);
    expect(repo.items.single.resolved, false);
    expect(find.text('Mã thao tác: $_a'), findsOneWidget);
    expect(find.textContaining('Báo cáo cần giữ'), findsOneWidget);
  });
  testWidgets('Rapid Retry taps open just one confirmation dialog',
      (tester) async {
    repo.items = [operation()];
    await mount(tester);
    final card = await operationCard(tester, _a),
        button = actionIn(card, 'Thử lại (Retry)');
    await tester.ensureVisible(button);
    await tester.pumpAndSettle();
    await tester.tap(button);
    // The modal is expected to intercept this second tap on the old control.
    await tester.tap(button, warnIfMissed: false);
    await tester.pumpAndSettle();
    expect(find.byType(AlertDialog), findsOneWidget);
    await tapVisible(tester, find.text('Giữ lại'));
    expect(repo.retries, 0);
  });
  for (final action in ['Retry', 'Discard']) {
    testWidgets('$action locks all write controls until its request finishes',
        (tester) async {
      final pending = Completer<void>();
      if (action == 'Retry') {
        repo.retryPending = pending.future;
      } else {
        repo.resolutionPending = pending.future;
      }
      repo.items = [operation()];
      await mount(tester);
      await ask(tester, action);
      await confirm(tester, action, settle: false);
      await tester.pump(const Duration(milliseconds: 350));
      for (final widget in tester.widgetList<TextButton>(
          find.byWidgetPredicate((w) => w is TextButton))) {
        expect(widget.onPressed, isNull);
      }
      expect(find.text('Đang đồng bộ…'), findsOneWidget);
      expect(repo.retries + repo.resolutions, 1);
      pending.complete();
      await tester.pumpAndSettle();
      expect(find.text('Đang đồng bộ…'), findsNothing);
      expect(repo.retries + repo.resolutions, 1);
    });
    testWidgets(
        '$action 503 retains the conflict instead of displaying a false success',
        (tester) async {
      repo.error =
          const ApiException('Máy chủ tạm thời chưa sẵn sàng', statusCode: 503);
      repo.items = [operation()];
      await mount(tester);
      await ask(tester, action);
      await confirm(tester, action);
      expect(find.text('Máy chủ tạm thời chưa sẵn sàng'), findsOneWidget);
      expect(find.text('Xung đột, cần kiểm tra'), findsOneWidget);
      expect(find.text('Đã đồng bộ'), findsNothing);
      expect(repo.items.single.resolved, false);
      expect(find.text('Đã hủy thao tác trên máy; giữ để tham khảo'),
          findsNothing);
    });
    testWidgets(
        '$action 401 invokes the session handler once without accepting the operation',
        (tester) async {
      repo.error = const ApiException('Phiên đã hết hạn', statusCode: 401);
      repo.items = [operation()];
      await mount(tester);
      await ask(tester, action);
      await confirm(tester, action);
      expect(expired, 1);
      expect(repo.items.single.resolved, false);
      expect(find.text('Đã đồng bộ'), findsNothing);
    });
  }
  testWidgets('A work-order 403 keeps the signed-in session and saved report',
      (tester) async {
    repo.error =
        const ApiException('Phiếu đã chuyển người nhận', statusCode: 403);
    repo.items = [operation()];
    await mount(tester);
    await ask(tester, 'Retry');
    await confirm(tester, 'Retry');
    expect(expired, 0);
    expect(find.text('Phiếu đã chuyển người nhận'), findsOneWidget);
    expect(find.textContaining('Báo cáo cần giữ'), findsOneWidget);
  });
  testWidgets(
      'A validation refusal stays actionable and does not discard the conflict',
      (tester) async {
    repo.error = const WorkOrderValidation('Còn yêu cầu vật tư chờ duyệt.');
    repo.items = [operation()];
    await mount(tester);
    await ask(tester, 'Retry');
    await confirm(tester, 'Retry');
    expect(find.text('Còn yêu cầu vật tư chờ duyệt.'), findsOneWidget);
    expect(repo.resolutions, 0);
    expect(repo.items.single.resolved, false);
  });
  testWidgets('Unexpected retry errors keep data and hide internal diagnostics',
      (tester) async {
    repo.error = StateError('private diagnostic');
    repo.items = [operation()];
    await mount(tester);
    await ask(tester, 'Retry');
    await confirm(tester, 'Retry');
    expect(find.text('Chưa hoàn tất đồng bộ. Dữ liệu vẫn được giữ để thử lại.'),
        findsOneWidget);
    expect(find.textContaining('private diagnostic'), findsNothing);
    expect(repo.items.single.resolved, false);
    expect(tester.takeException(), isNull);
  });
  testWidgets(
      'A retry receipt updates counts but retains the linked old report',
      (tester) async {
    final old = operation();
    repo.items = [old];
    repo.retryHook = (user, uuid) async {
      repo.items = [
        copyOperation(old, resolved: true),
        operation(uuid: _b, status: 'SYNCED', payload: {'retryOf': old.uuid})
      ];
      repo.events.add(null);
    };
    await mount(tester);
    await ask(tester, 'Retry');
    await confirm(tester, 'Retry');
    expect(find.text('Đang chờ: 0 · Đã đồng bộ: 1 · Cần kiểm tra: 0'),
        findsOneWidget);
    final oldCard = await operationCard(tester, _a);
    expect(
        find.descendant(
            of: oldCard,
            matching: find.text('Đã tạo lần thử mới; giữ để tham khảo')),
        findsOneWidget);
    expect(
        find.descendant(
            of: oldCard, matching: find.textContaining('Báo cáo cần giữ')),
        findsOneWidget);
    expect(actionIn(oldCard, 'Thử lại (Retry)'), findsNothing);
  });
  testWidgets(
      'Connection events enable online recovery controls without losing the queue',
      (tester) async {
    repo.offline = true;
    repo.items = [operation()];
    await mount(tester);
    repo.offline = false;
    repo.connections.add(null);
    await tester.pumpAndSettle();
    final card = await operationCard(tester, _a);
    expect(
        tester.widget<TextButton>(actionIn(card, 'Thử lại (Retry)')).onPressed,
        isNotNull);
    expect(
        tester
            .widget<TextButton>(actionIn(card, 'Hủy thao tác (Discard)'))
            .onPressed,
        isNotNull);
    expect(repo.items.single.uuid, _a);
  });
  testWidgets('Sync events update a visible queue without manual reload',
      (tester) async {
    repo.items = [operation(status: 'PENDING')];
    await mount(tester);
    repo.items = [copyOperation(repo.items.single, status: 'SYNCED')];
    repo.events.add(null);
    await tester.pumpAndSettle();
    expect(find.text('Đã đồng bộ'), findsOneWidget);
    expect(find.text('Thử lại (Retry)'), findsNothing);
    expect(repo.calls, 0);
  });
  for (final action in ['Retry', 'Discard', 'Sync']) {
    for (final denied in [false, true]) {
      testWidgets(
          'Leaving $action ignores a late ${denied ? '401' : 'success'} callback',
          (tester) async {
        final pending = Completer<void>();
        if (action == 'Retry') {
          repo.retryPending = pending.future;
        } else if (action == 'Discard') {
          repo.resolutionPending = pending.future;
        } else {
          repo.syncPending = pending.future;
        }
        repo.items = [
          operation(status: action == 'Sync' ? 'PENDING' : 'CONFLICT')
        ];
        await mount(tester);
        if (action == 'Sync') {
          await tapVisible(tester, find.text('Đồng bộ ngay'), settle: false);
        } else {
          await ask(tester, action);
          await confirm(tester, action, settle: false);
        }
        await tester.pump(const Duration(milliseconds: 350));
        await tester.pumpWidget(const SizedBox());
        if (denied) {
          pending.completeError(
              const ApiException('Expired old screen', statusCode: 401));
        } else {
          pending.complete();
        }
        await tester.pumpAndSettle();
        expect(expired, 0);
        expect(tester.takeException(), isNull);
        expect(repo.events.hasListener, false);
        expect(repo.connections.hasListener, false);
      });
    }
  }
  testWidgets(
      'Pending queue reads can complete safely after the page is removed',
      (tester) async {
    final pending = Completer<List<LocalOperation>>();
    repo.readHook = (_) => pending.future;
    await mount(tester, settle: false);
    await tester.pumpWidget(const SizedBox());
    pending.complete([operation()]);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(repo.events.hasListener, false);
  });
  testWidgets(
      'Long reports fit a small phone with enlarged text and accessible actions',
      (tester) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    repo.items = [
      operation(payload: {
        'solution': List.filled(40, 'Báo cáo bảo trì dài').join(' ')
      })
    ];
    await mount(tester, scale: 1.5);
    final card = await operationCard(tester, _a);
    await tester.ensureVisible(actionIn(card, 'Thử lại (Retry)'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });
}
