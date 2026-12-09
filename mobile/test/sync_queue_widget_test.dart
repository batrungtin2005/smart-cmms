import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:smart_cmms_mobile/core/local/local_operation.dart';
import 'package:smart_cmms_mobile/core/network/api_client.dart';
import 'package:smart_cmms_mobile/features/auth/presentation/auth_controller.dart';
import 'package:smart_cmms_mobile/features/home/presentation/technician_home_page.dart';
import 'package:smart_cmms_mobile/features/work_orders/domain/local_work_orders.dart';
import 'package:smart_cmms_mobile/features/work_orders/domain/sync_work_orders.dart';
import 'package:smart_cmms_mobile/features/work_orders/domain/work_order.dart';
import 'package:smart_cmms_mobile/features/work_orders/presentation/sync_queue_page.dart';
import 'support/auth_fixtures.dart';
import 'support/asset_fixtures.dart';
import 'support/work_order_fixtures.dart';

class SyncWidgetRepository extends FakeWorkOrderRepository
    implements LocalWorkOrders, SyncWorkOrders {
  final events = StreamController<void>.broadcast(),
      connections = StreamController<void>.broadcast();
  List<LocalOperation> items = [];
  int calls = 0, resolutions = 0;
  int retries = 0;
  String? retriedUuid;
  Future<void>? retryPending;
  Object? error;
  @override
  bool offline = false;
  @override
  bool syncing = false;
  @override
  bool get syncAvailable => true;
  @override
  Stream<void> get syncChanges => events.stream;
  @override
  Stream<void> get connectionChanges => connections.stream;
  @override
  Future<void> recheckConnection() async {}
  @override
  Future<void> synchronize(String user, {bool manual = true}) async {
    calls++;
    if (error != null) throw error!;
    items = items
        .map((o) => LocalOperation(
            uuid: o.uuid,
            type: o.type,
            targetId: o.targetId,
            payload: o.payload,
            createdAt: o.createdAt,
            status: 'SYNCED',
            retryable: false))
        .toList();
    events.add(null);
  }

  @override
  Future<void> retryOperation(String user, String operationUuid) async {
    retries++;
    retriedUuid = operationUuid;
    if (error != null) throw error!;
    await retryPending;
  }

  @override
  Future<void> useServerVersion(String user, String id) async {
    resolutions++;
    items = items
        .map((o) => LocalOperation(
            uuid: o.uuid,
            type: o.type,
            targetId: o.targetId,
            payload: o.payload,
            createdAt: o.createdAt,
            status: o.status,
            retryable: false,
            resolved: true))
        .toList();
    events.add(null);
  }

  @override
  Future<List<LocalOperation>> queuedOperations(String user) async => items;
  @override
  Future<SavedWorkDraft?> loadDraft(String user, String id) async => null;
  @override
  Future<void> saveDraft(String user, String id, SavedWorkDraft draft) async {}
  @override
  Future<void> deleteDraft(String user, String id) async {}
}

void main() {
  late SyncWidgetRepository repo;
  setUp(() => repo = SyncWidgetRepository());
  tearDown(() async {
    await repo.events.close();
    await repo.connections.close();
  });
  LocalOperation op({String status = 'PENDING'}) => LocalOperation(
      uuid: workId,
      type: 'COMPLETE_WORK_ORDER',
      targetId: workId,
      payload: {'solution': 'Báo cáo đã lưu'},
      createdAt: DateTime.utc(2026, 11, 29),
      status: status,
      retryable: false);
  Future<void> mount(WidgetTester tester,
      {Future<void> Function()? expired}) async {
    await tester.pumpWidget(MaterialApp(
        home: SyncQueuePage(
            local: repo,
            userId: technician.id,
            onClose: () {},
            onSessionExpired: expired)));
    await tester.pumpAndSettle();
  }

  testWidgets(
      'Manual sync updates per-operation result and keeps the original UUID visible',
      (tester) async {
    repo.items = [op()];
    await mount(tester);
    expect(find.text('Chờ đồng bộ'), findsOneWidget);
    await tester.tap(find.text('Đồng bộ ngay'));
    await tester.pumpAndSettle();
    expect(repo.calls, 1);
    expect(find.text('Đã đồng bộ'), findsOneWidget);
    expect(find.text('Mã thao tác: $workId'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
  testWidgets(
      'Conflict recovery requires confirmation and retains the saved report',
      (tester) async {
    repo.items = [op(status: 'CONFLICT')];
    await mount(tester);
    final recover = find.text('Hủy thao tác (Discard)');
    await tester.ensureVisible(recover);
    await tester.tap(recover);
    await tester.pumpAndSettle();
    expect(find.text('Hủy thao tác trên máy?'), findsOneWidget);
    expect(repo.resolutions, 0);
    await tester.tap(find.widgetWithText(FilledButton, 'Hủy thao tác'));
    await tester.pumpAndSettle();
    expect(repo.resolutions, 1);
    expect(find.text('Đã hủy thao tác trên máy; giữ để tham khảo'),
        findsOneWidget);
    expect(find.textContaining('Báo cáo đã lưu'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
  testWidgets(
      'Expired sync invokes the session handler without reporting success',
      (tester) async {
    repo.items = [op()];
    repo.error = const ApiException('Phiên đã hết hạn', statusCode: 401);
    var expired = 0;
    await mount(tester, expired: () async {
      expired++;
    });
    await tester.tap(find.text('Đồng bộ ngay'));
    await tester.pumpAndSettle();
    expect(expired, 1);
    expect(find.text('Đã đồng bộ'), findsNothing);
    expect(find.text('Phiên đã hết hạn'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
  testWidgets(
      'Stock conflict shows the server message and requested material quantities',
      (tester) async {
    repo.items = [
      LocalOperation(
          uuid: workId,
          type: 'REQUEST_MATERIALS',
          targetId: workId,
          payload: {
            'partLabels': [
              {
                'name': 'Vòng bi',
                'code': 'PART-001',
                'quantity': 2,
                'unit': 'Cái',
                'stockAtSelection': 1
              }
            ]
          },
          createdAt: DateTime.utc(2026, 12, 9),
          status: 'CONFLICT',
          retryable: false,
          error: 'Part is inactive or stock is insufficient',
          result: const {'code': 'HTTP_409'})
    ];
    await mount(tester);
    expect(find.text('Cần kiểm tra vật tư và tồn kho'), findsOneWidget);
    expect(
        find.text('Part is inactive or stock is insufficient'), findsOneWidget);
    expect(find.textContaining('Yêu cầu: 2 Cái'), findsOneWidget);
    expect(find.text('Tồn khi chọn: 1 Cái'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
  testWidgets('Retry asks for confirmation and sends one operation UUID',
      (tester) async {
    repo.items = [op(status: 'CONFLICT')];
    await mount(tester);
    final retry = find.text('Thử lại (Retry)');
    await tester.ensureVisible(retry);
    await tester.pumpAndSettle();
    await tester.tap(retry);
    await tester.pumpAndSettle();
    expect(find.text('Thử lại thao tác?'), findsOneWidget);
    expect(repo.retries, 0);
    await tester.tap(find.text('Giữ lại'));
    await tester.pumpAndSettle();
    expect(repo.retries, 0);
    await tester.tap(retry);
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Thử lại'));
    await tester.pumpAndSettle();
    expect(repo.retries, 1);
    expect(repo.retriedUuid, workId);
    await tester.pumpWidget(const SizedBox());
  });
  testWidgets('Offline conflicts keep Retry and Discard disabled',
      (tester) async {
    repo.offline = true;
    repo.items = [op(status: 'CONFLICT')];
    await mount(tester);
    for (final label in ['Thử lại (Retry)', 'Hủy thao tác (Discard)']) {
      final button =
          tester.widget<TextButton>(find.widgetWithText(TextButton, label));
      expect(button.onPressed, isNull);
    }
    expect(repo.retries, 0);
    expect(repo.resolutions, 0);
    await tester.pumpWidget(const SizedBox());
  });
  testWidgets('Unknown outcomes offer a retry without allowing discard',
      (tester) async {
    repo.items = [
      LocalOperation(
          uuid: workId,
          type: 'PAUSE_WORK_ORDER',
          targetId: workId,
          payload: const {'reason': 'Chờ vật tư'},
          createdAt: DateTime.utc(2026, 12, 9),
          status: 'FAILED',
          retryable: true)
    ];
    await mount(tester);
    expect(find.text('Hủy thao tác (Discard)'), findsNothing);
    expect(find.textContaining('Thử lại sẽ dùng nguyên mã'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
  testWidgets(
      'Signed-in home starts sync, reacts to reconnection and cancels its retry timer',
      (tester) async {
    final controller = AuthController(FakeAuthRepository())..user = technician;
    await tester.pumpWidget(MaterialApp(
        home: TechnicianHomePage(
            controller: controller,
            assetRepository: FakeAssetRepository(),
            workOrderRepository: repo)));
    await tester.pumpAndSettle();
    expect(repo.calls, 1);
    repo.connections.add(null);
    await tester.pumpAndSettle();
    expect(repo.calls, 2);
    await tester.pump(const Duration(seconds: 30));
    await tester.pumpAndSettle();
    expect(repo.calls, 3);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 60));
    expect(repo.calls, 3);
    controller.dispose();
  });
}
