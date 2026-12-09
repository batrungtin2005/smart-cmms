import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:uuid/uuid.dart';
import 'package:smart_cmms_mobile/core/local/local_operation.dart';
import 'package:smart_cmms_mobile/core/local/local_store.dart';
import 'package:smart_cmms_mobile/core/network/api_client.dart';
import 'package:smart_cmms_mobile/core/network/connection_monitor.dart';
import 'package:smart_cmms_mobile/features/work_orders/data/offline_work_order_repository.dart';
import 'package:smart_cmms_mobile/features/work_orders/data/work_order_codec.dart';
import 'package:smart_cmms_mobile/features/work_orders/domain/work_order.dart';
import 'support/auth_fixtures.dart';
import 'support/work_order_fixtures.dart';
import 'work_order_sync_test.dart' show RecordingGateway;

class _FreshRemote extends FakeWorkOrderRepository {
  late WorkOrder current;
  MaterialRequest? request;
  @override
  Future<WorkOrder> detail(String id, String user) async {
    if (detailError != null) throw detailError!;
    return current;
  }

  @override
  Future<ResultPage<StockPart>> parts(String user,
          {String search = '', int page = 1}) async =>
      const ResultPage(items: [fixturePart], page: 1, totalPages: 1, total: 1);
  @override
  Future<ResultPage<MaterialRequest>> materials(String id, String user,
      {MaterialStatus? status, int page = 1}) async {
    if (materialsError != null) throw materialsError!;
    if (materialsHook != null) return materialsHook!(id, user, status, page);
    return const ResultPage<MaterialRequest>(
        items: [], page: 1, totalPages: 0, total: 0);
  }

  @override
  Future<MaterialRequest> materialDetail(
          MaterialRequest supplied, String user) async =>
      request!;
}

void main() {
  sqfliteFfiInit();
  late LocalStore store;
  late ConnectionMonitor connection;
  late _FreshRemote remote;
  late RecordingGateway gateway;
  late OfflineWorkOrderRepository repo;
  late String file;
  final user = technician.id;
  const report = SavedWorkDraft(
      report: CompletionDraft(rootCause: 'Mòn vòng bi', solution: 'Đã thay'),
      material: MaterialDraft(parts: []));
  LocalStore open() => LocalStore(
      scope: 'api', factory: databaseFactoryFfiNoIsolate, databasePath: file);
  OfflineWorkOrderRepository create() => OfflineWorkOrderRepository(
      remote: remote,
      store: store,
      connection: connection,
      syncGateway: gateway);
  setUp(() async {
    file = '${Directory.systemTemp.path}/sv05-retry-${const Uuid().v4()}.db';
    store = open();
    connection = ConnectionMonitor();
    remote = _FreshRemote();
    gateway = RecordingGateway();
    remote.current = WorkOrder(
        id: workId,
        code: 'WO-TEST-001',
        title: 'Kiểm tra bơm',
        assetId: 'asset-id',
        assetCode: 'AST-001',
        assetName: 'Máy bơm',
        technicianId: user,
        priority: WorkOrderPriority.critical,
        status: WorkOrderStatus.assigned,
        syncSequence: 8);
    repo = create();
  });
  tearDown(() async {
    await repo.close();
    await store.close();
    await connection.close();
    for (final suffix in ['', '-wal', '-shm', '-journal']) {
      final f = File(file + suffix);
      if (await f.exists()) await f.delete();
    }
  });
  Future<LocalOperation> conflict(
      {String type = 'START_WORK_ORDER',
      Map<String, dynamic> payload = const {},
      String code = 'HTTP_409'}) async {
    final op = LocalOperation(
        uuid: const Uuid().v4(),
        type: type,
        targetId: workId,
        createdAt: DateTime.utc(2026, 12, 8),
        payload: {
          'baseSequence': 1,
          'workOrderCode': 'WO-TEST-001',
          ...payload
        });
    await store.put(user, 'order', workId,
        encodeOrder(remote.current.copyWith(syncSequence: 1)));
    await store.enqueue(
        user, op, encodeOrder(remote.current.copyWith(pendingSync: true)));
    await store.freeze(user, op.uuid, {
      'operationUuid': op.uuid,
      'type': type,
      'targetId': workId,
      'expectedSequence': 1,
      'occurredAt': op.createdAt.toIso8601String(),
      'payload': payload
    });
    await store.recordResult(user, op.uuid, {
      'operationUuid': op.uuid,
      'status': 'CONFLICT',
      'code': code,
      'error': 'Server conflict',
      'retryable': false
    });
    await repo.saveDraft(user, workId, report);
    return (await store.operations(user)).last;
  }

  test(
      'Confirmed conflict retries with fresh sequence and UUID while preserving original receipt and draft',
      () async {
    final old = await conflict();
    await repo.retryOperation(user, old.uuid);
    final operations = await store.operations(user);
    expect(operations.length, 2);
    expect(operations.first.resolved, true);
    expect(operations.first.envelope, old.envelope);
    expect(operations.first.result, old.result);
    expect(operations.last.uuid, isNot(old.uuid));
    expect(operations.last.payload['retryOf'], old.uuid);
    expect(operations.last.status, 'SYNCED');
    expect(gateway.sent.single['expectedSequence'], 8);
    expect(gateway.sent.single.containsKey('dependsOn'), false);
    expect(
        DateTime.parse(gateway.sent.single['occurredAt'])
            .isAfter(old.createdAt),
        true);
    expect((await repo.loadDraft(user, workId))!.report.solution,
        report.report.solution);
  });
  test(
      'A lost response to the new attempt survives restart and retries the exact same request',
      () async {
    final old = await conflict();
    gateway.hook = (_) async =>
        throw const ApiException('Lost response', isConnectionFailure: true);
    await repo.retryOperation(user, old.uuid);
    final frozen = jsonEncode(gateway.sent.single);
    final replacement = (await store.operations(user)).last;
    expect(replacement.status, 'FAILED');
    await repo.close();
    await store.close();
    store = open();
    repo = create();
    gateway.hook = null;
    connection.setOffline(false);
    await repo.retryOperation(user, replacement.uuid);
    expect(jsonEncode(gateway.sent.last), frozen);
    expect((await store.operations(user)).length, 2);
    expect((await store.operations(user)).last.status, 'SYNCED');
  });
  test(
      'A repeated Retry on an already replaced UUID does not create another attempt',
      () async {
    final old = await conflict();
    await Future.wait([
      repo.retryOperation(user, old.uuid),
      repo.retryOperation(user, old.uuid)
    ]);
    expect((await store.operations(user)).length, 2);
    expect(gateway.sent.length, 1);
  });
  test('A dependent chain is never partially rebased or silently discarded',
      () async {
    final old = await conflict();
    await store.enqueue(
        user,
        LocalOperation(
            uuid: const Uuid().v4(),
            type: 'COMPLETE_WORK_ORDER',
            targetId: workId,
            payload: {'dependsOn': old.uuid, 'solution': 'Giữ báo cáo'},
            createdAt: DateTime.now()),
        encodeOrder(remote.current.copyWith(pendingSync: true)));
    await expectLater(repo.retryOperation(user, old.uuid),
        throwsA(isA<WorkOrderValidation>()));
    expect((await store.operations(user)).every((o) => !o.resolved), true);
    expect(gateway.sent, isEmpty);
  });
  test(
      'A used UUID collision cannot be converted into a duplicate business action',
      () async {
    final old = await conflict(code: 'IDEMPOTENCY_KEY_REUSED');
    await expectLater(repo.retryOperation(user, old.uuid),
        throwsA(isA<WorkOrderValidation>()));
    expect((await store.operations(user)).single.resolved, false);
    expect(gateway.sent, isEmpty);
  });
  test('Changed state and failed fresh reads preserve the original conflict',
      () async {
    final old = await conflict();
    remote.current = remote.current.copyWith(status: WorkOrderStatus.completed);
    await expectLater(repo.retryOperation(user, old.uuid),
        throwsA(isA<WorkOrderValidation>()));
    remote.detailError =
        const ApiException('Server unavailable', statusCode: 503);
    await expectLater(
        repo.retryOperation(user, old.uuid), throwsA(isA<ApiException>()));
    expect((await store.operations(user)).single.resolved, false);
    expect((await store.read(user, 'projection', workId))!, isNotNull);
    expect(gateway.sent, isEmpty);
  });
  test('Forbidden or unknown accounts cannot replace another account intent',
      () async {
    final old = await conflict();
    await expectLater(repo.retryOperation('other-user', old.uuid),
        throwsA(isA<WorkOrderValidation>()));
    remote.detailError = const ApiException('Reassigned', statusCode: 403);
    await expectLater(repo.retryOperation(user, old.uuid),
        throwsA(isA<WorkOrderValidation>()));
    expect((await store.operations(user)).single.resolved, false);
    expect(gateway.sent, isEmpty);
  });
  test(
      'Completion retry checks current pending material requests before any write',
      () async {
    remote.current =
        remote.current.copyWith(status: WorkOrderStatus.inProgress);
    final old = await conflict(type: 'COMPLETE_WORK_ORDER', payload: {
      'rootCause': 'Mòn',
      'solution': 'Thay',
      'completionNotes': ''
    });
    remote.materialsHook = (id, user, status, page) async =>
        const ResultPage(items: [], page: 1, totalPages: 2, total: 25);
    await expectLater(repo.retryOperation(user, old.uuid),
        throwsA(isA<WorkOrderValidation>()));
    expect((await store.operations(user)).single.resolved, false);
    expect(gateway.sent, isEmpty);
  });
  test(
      'Material retry restores the material projection and preserves a transient failure',
      () async {
    remote.current =
        remote.current.copyWith(status: WorkOrderStatus.inProgress);
    final old = await conflict(type: 'REQUEST_MATERIALS', payload: {
      'items': [
        {'partId': stockId, 'quantity': 2}
      ],
      'notes': 'Chờ kho',
      'partLabels': [
        {'code': fixturePart.code, 'name': fixturePart.name, 'quantity': 2}
      ],
    });
    gateway.hook =
        (_) async => throw const ApiException('Retry later', statusCode: 503);
    await repo.retryOperation(user, old.uuid);
    final created = (await store.operations(user)).last;
    final material = (await store.localMaterials(user, workId)).single;
    expect(created.payload['retryOf'], old.uuid);
    expect(created.status, 'FAILED');
    expect(material['id'], created.payload['localRequestId']);
    expect(material['pendingSync'], true);
    expect((material['items'] as List).single['quantity'], 2);
  });
  test(
      'SQLite rollback cannot resolve the old operation if replacement insertion fails',
      () async {
    final old = await conflict();
    await expectLater(
        store.reconcile(user, workId, encodeOrder(remote.current), null, null,
            resolve: true,
            replacement: LocalOperation(
                uuid: old.uuid,
                type: old.type,
                targetId: workId,
                payload: {'retryOf': old.uuid},
                createdAt: DateTime.now()),
            projection: encodeOrder(remote.current)),
        throwsA(anything));
    expect((await store.operations(user)).single.resolved, false);
    expect(await store.read(user, 'projection', workId), isNotNull);
    expect((await repo.loadDraft(user, workId))!.report.solution,
        report.report.solution);
  });
  test(
      'An uncertain direct POST draft cannot be converted into a new retry intent',
      () async {
    final old = await conflict();
    await repo.saveDraft(
        user,
        workId,
        SavedWorkDraft(
            report: report.report,
            material: report.material,
            reviewRequired: true));
    await expectLater(repo.retryOperation(user, old.uuid),
        throwsA(isA<WorkOrderValidation>()));
    expect((await store.operations(user)).single.resolved, false);
    expect((await repo.loadDraft(user, workId))!.reviewRequired, true);
    expect(gateway.sent, isEmpty);
  });
  for (final scenario in [
    ('RESUME_WORK_ORDER', WorkOrderStatus.onHold),
    ('PAUSE_WORK_ORDER', WorkOrderStatus.inProgress),
  ]) {
    test('${scenario.$1} retries only from its allowed fresh state', () async {
      remote.current = remote.current.copyWith(status: scenario.$2);
      final old =
          await conflict(type: scenario.$1, payload: {'reason': 'Chờ dụng cụ'});
      await repo.retryOperation(user, old.uuid);
      expect(gateway.sent.single['type'], scenario.$1);
      expect(gateway.sent.single['expectedSequence'], 8);
      expect((await store.operations(user)).last.status, 'SYNCED');
    });
  }
  test(
      'Valid completion retry preserves the report in its new pending projection',
      () async {
    remote.current =
        remote.current.copyWith(status: WorkOrderStatus.inProgress);
    final old = await conflict(type: 'COMPLETE_WORK_ORDER', payload: {
      'rootCause': 'Mòn vòng bi',
      'solution': 'Đã thay',
      'completionNotes': 'Đã chạy thử'
    });
    gateway.hook =
        (_) async => throw const ApiException('Retry later', statusCode: 503);
    await repo.retryOperation(user, old.uuid);
    expect((await store.read(user, 'projection', workId))!.data['status'],
        'completed');
    expect(gateway.sent.single['payload'], {
      'rootCause': 'Mòn vòng bi',
      'solution': 'Đã thay',
      'completionNotes': 'Đã chạy thử'
    });
  });
  test(
      'Cancellation retry resolves an already synced local request to its actual server ID',
      () async {
    remote.current =
        remote.current.copyWith(status: WorkOrderStatus.inProgress);
    final localId = const Uuid().v4(), requestId = const Uuid().v4();
    final parent = LocalOperation(
        uuid: const Uuid().v4(),
        type: 'REQUEST_MATERIALS',
        targetId: workId,
        payload: {'localRequestId': localId},
        createdAt: DateTime.utc(2026, 12, 8));
    await store.enqueue(user, parent, encodeOrder(remote.current));
    await store.recordResult(user, parent.uuid, {
      'operationUuid': parent.uuid,
      'status': 'SYNCED',
      'retryable': false,
      'data': {'requestId': requestId},
      'sequence': 8
    });
    remote.request = MaterialRequest(
        id: requestId,
        workOrderId: workId,
        requestedById: user,
        status: MaterialStatus.pending,
        createdAt: DateTime.now());
    final old = await conflict(type: 'CANCEL_MATERIAL_REQUEST', payload: {
      'requestId': localId,
      'localRequest': true,
      'reason': 'Không cần nữa'
    });
    await repo.retryOperation(user, old.uuid);
    expect(gateway.sent.single['payload'],
        {'requestId': requestId, 'reason': 'Không cần nữa'});
    expect((await store.operations(user)).length, 3);
  });
}
