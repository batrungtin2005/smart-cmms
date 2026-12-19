import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:path/path.dart' as path;
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:smart_cmms_mobile/core/local/local_store.dart';
import 'package:smart_cmms_mobile/core/network/api_client.dart';
import 'package:smart_cmms_mobile/core/network/connection_monitor.dart';
import 'package:smart_cmms_mobile/features/work_orders/data/offline_work_order_repository.dart';
import 'package:smart_cmms_mobile/features/work_orders/domain/work_order.dart';

import 'support/work_order_fixtures.dart';

const _job = WorkOrder(
    id: workId,
    code: 'WO-OFFLINE-PARTS',
    title: 'Bảo trì bơm',
    assetId: 'asset-offline-parts',
    assetCode: 'AST-001',
    assetName: 'Máy bơm',
    technicianId: 'technician-id',
    priority: WorkOrderPriority.high,
    status: WorkOrderStatus.inProgress,
    syncSequence: 7);
const _draft = MaterialDraft(
    parts: [PartSelection(fixturePart, 2)], notes: '  Thay vòng bi  ');

MaterialRequest _serverRequest(
        {MaterialStatus status = MaterialStatus.pending,
        String owner = 'technician-id'}) =>
    MaterialRequest(
        id: 'server-request',
        workOrderId: workId,
        requestedById: owner,
        status: status,
        createdAt: DateTime.utc(2026, 12, 18),
        items: const [
          UsedPart(
              partId: stockId,
              code: 'PART-001',
              name: 'Vòng bi',
              unit: 'Cái',
              quantity: 2)
        ]);

class _Remote extends FakeWorkOrderRepository {
  int partReads = 0, materialReads = 0, cancels = 0;
  WorkOrder order = _job;
  List<StockPart> stock = [fixturePart];
  List<MaterialRequest> requests = [];
  Object? cancelError;

  @override
  Future<WorkOrder> detail(String id, String technicianId) async => order;

  @override
  Future<ResultPage<StockPart>> parts(String technicianId,
      {String search = '', int page = 1}) async {
    partReads++;
    if (partsError != null) throw partsError!;
    final matching = stock
        .where((p) => '${p.code} ${p.name}'
            .toLowerCase()
            .contains(search.trim().toLowerCase()))
        .toList();
    return ResultPage(
        items: matching.skip((page - 1) * 20).take(20).toList(),
        page: page,
        total: matching.length,
        totalPages: (matching.length / 20).ceil());
  }

  @override
  Future<ResultPage<MaterialRequest>> materials(String id, String technicianId,
      {MaterialStatus? status, int page = 1}) async {
    materialReads++;
    if (materialsError != null) throw materialsError!;
    final matching = requests
        .where((r) =>
            r.workOrderId == id && (status == null || r.status == status))
        .toList();
    return ResultPage(
        items: matching.skip((page - 1) * 20).take(20).toList(),
        page: page,
        total: matching.length,
        totalPages: (matching.length / 20).ceil());
  }

  @override
  Future<MaterialRequest> materialDetail(
          MaterialRequest request, String technicianId) async =>
      requests.singleWhere((r) => r.id == request.id);

  @override
  Future<MaterialRequest> cancelMaterial(
      MaterialRequest request, String reason, String technicianId) async {
    cancels++;
    if (cancelError != null) throw cancelError!;
    return request.cancelled(reason.trim());
  }
}

void main() {
  sqfliteFfiInit();
  const user = 'technician-id';
  late Directory directory;
  late LocalStore store;
  late ConnectionMonitor connection;
  late _Remote remote;
  late OfflineWorkOrderRepository repo;

  LocalStore openStore([String scope = 'parts-api']) => LocalStore(
      scope: scope,
      factory: databaseFactoryFfiNoIsolate,
      databasePath: path.join(directory.path, 'cache.db'));
  OfflineWorkOrderRepository repository(
          {Future<void> Function(String)? checkAccess}) =>
      OfflineWorkOrderRepository(
          remote: remote,
          store: store,
          connection: connection,
          checkAccess: checkAccess);
  Future<void> reopen([String scope = 'parts-api']) async {
    await repo.close();
    await store.close();
    store = openStore(scope);
    repo = repository();
  }

  Future<void> download() async {
    await repo.detail(workId, user);
    await repo.parts(user);
    await repo.materials(workId, user);
  }

  setUp(() async {
    directory = await Directory.systemTemp.createTemp('sv05-parts-');
    store = openStore();
    remote = _Remote();
    connection = ConnectionMonitor();
    repo = repository();
  });
  tearDown(() async {
    await repo.close();
    await store.close();
    await connection.close();
    await directory.delete(recursive: true);
  });

  group('SQLite parts cache', () {
    test('Reopening preserves Unicode, unit, stock and pagination metadata',
        () async {
      final live = await repo.parts(user);
      expect(live.cachedAt, isNull);
      final savedAt = (await store.read(user, 'parts', ':1'))!.savedAt;
      await reopen();
      connection.setOffline(true);
      final cached = await repo.parts(user);
      expect(cached.cachedAt, savedAt);
      expect(cached.items.single.name, 'Vòng bi');
      expect(cached.items.single.unit, 'Cái');
      expect(cached.items.single.stock, 12);
      expect([cached.page, cached.total, cached.totalPages], [1, 1, 1]);
      expect(remote.partReads, 1);
    });

    test('Transport failure uses existing snapshot and retains its timestamp',
        () async {
      await repo.parts(user);
      final before = (await store.read(user, 'parts', ':1'))!.savedAt;
      remote.partsError =
          const ApiException('Connection lost', isConnectionFailure: true);
      final cached = await repo.parts(user);
      expect(cached.items.single.id, stockId);
      expect(cached.cachedAt, before);
      expect(connection.offline, isTrue);
      expect((await store.read(user, 'parts', ':1'))!.savedAt, before);
    });

    for (final status in [401, 403, 404, 429, 500]) {
      test('HTTP $status is not replaced by a previously cached parts page',
          () async {
        await repo.parts(user);
        remote.partsError = ApiException('HTTP $status', statusCode: status);
        await expectLater(repo.parts(user), throwsA(isA<ApiException>()));
        expect(connection.offline, isFalse);
      });
    }

    test('A connection failure before first download never invents stock',
        () async {
      remote.partsError =
          const ApiException('Offline', isConnectionFailure: true);
      await expectLater(repo.parts(user), throwsA(isA<WorkOrderValidation>()));
      expect(await store.all(user, 'parts'), isEmpty);
    });

    test('Search merges downloaded pages, de-duplicates and paginates locally',
        () async {
      remote.stock = List.generate(
          25,
          (i) => StockPart(
              id: 'part-$i',
              code: 'PT-$i',
              name: 'Bơm $i',
              unit: 'Cái',
              stock: i));
      await repo.parts(user);
      await repo.parts(user, page: 2);
      await repo.parts(user, search: 'PT-1');
      final reads = remote.partReads;
      connection.setOffline(true);
      final first = await repo.parts(user, search: '  BƠM  ');
      final second = await repo.parts(user, search: '  BƠM  ', page: 2);
      expect([first.total, first.totalPages, first.items.length], [25, 2, 20]);
      expect(second.items.length, 5);
      expect(
          {...first.items.map((p) => p.id), ...second.items.map((p) => p.id)},
          hasLength(25));
      expect(remote.partReads, reads);
    });

    test('An unmatched search returns an empty cached result', () async {
      await repo.parts(user);
      connection.setOffline(true);
      final result = await repo.parts(user, search: 'NO-SUCH-PART');
      expect(result.items, isEmpty);
      expect(result.total, 0);
      expect(result.totalPages, 0);
      expect(result.cachedAt, isNotNull);
    });

    test('Another account cannot read downloaded stock or material requests',
        () async {
      await download();
      connection.setOffline(true);
      await expectLater(
          repo.parts('other-tech'), throwsA(isA<WorkOrderValidation>()));
      await expectLater(repo.materials(workId, 'other-tech'),
          throwsA(isA<WorkOrderValidation>()));
    });

    test('A different API scope cannot read stock in the same SQLite file',
        () async {
      await repo.parts(user);
      await reopen('different-server');
      connection.setOffline(true);
      await expectLater(repo.parts(user), throwsA(isA<WorkOrderValidation>()));
      await reopen();
      expect((await repo.parts(user)).items.single.id, stockId);
    });

    test('An expired local session cannot read cached stock', () async {
      await repo.parts(user);
      await repo.close();
      repo = repository(checkAccess: (_) async {
        throw const ApiException('Expired', statusCode: 401);
      });
      connection.setOffline(true);
      await expectLater(repo.parts(user), throwsA(isA<ApiException>()));
    });

    test('A successful reconnect replaces old stock instead of retaining it',
        () async {
      await repo.parts(user);
      remote.stock = const [
        StockPart(
            id: stockId,
            code: 'PART-001',
            name: 'Vòng bi mới',
            unit: 'Bộ',
            stock: 4)
      ];
      final refreshed = await repo.parts(user);
      expect(refreshed.cachedAt, isNull);
      connection.setOffline(true);
      final cached = (await repo.parts(user)).items.single;
      expect(
          [cached.stock, cached.name, cached.unit], [4, 'Vòng bi mới', 'Bộ']);
    });
  });

  group('Offline material requests', () {
    test('Create survives restart with the same UUID, labels and stock',
        () async {
      await download();
      connection.setOffline(true);
      final request = await repo.requestMaterials(_job, _draft, user);
      final original = (await repo.queuedOperations(user)).single;
      expect(original.type, 'REQUEST_MATERIALS');
      expect(original.status, 'PENDING');
      expect(original.payload['localRequestId'], request.id);
      expect(original.payload['baseSequence'], 7);
      expect(request.notes, 'Thay vòng bi');
      await reopen();
      final restored = await repo.materialDetail(request, user);
      final queued = (await repo.queuedOperations(user)).single;
      expect(queued.uuid, original.uuid);
      expect(queued.payload, original.payload);
      expect(restored.pendingSync, isTrue);
      expect(restored.items.single.name, 'Vòng bi');
      expect(restored.items.single.quantity, 2);
      expect((await repo.materials(workId, user)).items.single.id, request.id);
      expect((await repo.parts(user)).items.single.stock, 12);
      expect(remote.materialCreates, 0);
    });

    test('Cancel persists, depends on create, removes pending and keeps stock',
        () async {
      await download();
      connection.setOffline(true);
      final request = await repo.requestMaterials(_job, _draft, user);
      await repo.cancelMaterial(request, '  Không cần nữa  ', user);
      final before = await repo.queuedOperations(user);
      await reopen();
      final after = await repo.queuedOperations(user);
      expect(after.map((o) => o.uuid).toList(),
          before.map((o) => o.uuid).toList());
      expect(after.last.type, 'CANCEL_MATERIAL_REQUEST');
      expect(after.last.payload['dependsOn'], after.first.uuid);
      expect(after.last.payload['requestId'], request.id);
      expect(after.last.payload['localRequest'], isTrue);
      expect(
          (await repo.materialDetail(request, user)).reason, 'Không cần nữa');
      expect(
          (await repo.materials(workId, user, status: MaterialStatus.pending))
              .total,
          0);
      expect(
          (await repo.materials(workId, user, status: MaterialStatus.cancelled))
              .total,
          1);
      expect((await repo.parts(user)).items.single.stock, 12);
      expect(remote.cancels, 0);
    });

    test('A stale pending object cannot cancel the same local request twice',
        () async {
      await download();
      connection.setOffline(true);
      final request = await repo.requestMaterials(_job, _draft, user);
      await repo.cancelMaterial(request, 'First cancel', user);
      await expectLater(repo.cancelMaterial(request, 'Duplicate', user),
          throwsA(isA<WorkOrderValidation>()));
      expect(await repo.queuedOperations(user), hasLength(2));
      expect((await repo.materialDetail(request, user)).reason, 'First cancel');
    });

    test('Concurrent cancellations produce only one cancel operation',
        () async {
      await download();
      connection.setOffline(true);
      final request = await repo.requestMaterials(_job, _draft, user);
      final first = repo.cancelMaterial(request, 'First', user);
      final second = repo.cancelMaterial(request, 'Second', user);
      await expectLater(second, throwsA(isA<WorkOrderValidation>()));
      await first;
      expect(await repo.queuedOperations(user), hasLength(2));
    });

    test('Cancelling a cached server request updates every status total',
        () async {
      remote.requests = [_serverRequest()];
      await download();
      await repo.materials(workId, user, status: MaterialStatus.pending);
      connection.setOffline(true);
      await repo.cancelMaterial(remote.requests.single, 'Không cần nữa', user);
      final all = await repo.materials(workId, user);
      final cancelled =
          await repo.materials(workId, user, status: MaterialStatus.cancelled);
      final pending =
          await repo.materials(workId, user, status: MaterialStatus.pending);
      expect([all.total, all.items.length], [1, 1]);
      expect([pending.total, pending.items.length], [0, 0]);
      expect([cancelled.total, cancelled.items.length], [1, 1]);
      expect(cancelled.totalPages, 1);
      expect(pending.totalPages, 0);
      expect((await repo.queuedOperations(user)).single.payload['localRequest'],
          isFalse);
    });

    test('A refreshed cancelled server page does not double-count the overlay',
        () async {
      remote.requests = [_serverRequest()];
      await download();
      connection.setOffline(true);
      await repo.cancelMaterial(remote.requests.single, 'Không cần nữa', user);
      remote.requests = [_serverRequest(status: MaterialStatus.cancelled)];
      connection.setOffline(false);
      final result =
          await repo.materials(workId, user, status: MaterialStatus.cancelled);
      expect([result.total, result.items.length], [1, 1]);
    });

    final invalidDrafts = <String, MaterialDraft>{
      'empty selection': const MaterialDraft(parts: []),
      'zero quantity':
          const MaterialDraft(parts: [PartSelection(fixturePart, 0)]),
      'negative quantity':
          const MaterialDraft(parts: [PartSelection(fixturePart, -1)]),
      'duplicate part': const MaterialDraft(parts: [
        PartSelection(fixturePart, 1),
        PartSelection(fixturePart, 2)
      ]),
      'long notes': MaterialDraft(
          parts: const [PartSelection(fixturePart, 1)], notes: 'x' * 1001),
    };
    for (final entry in invalidDrafts.entries) {
      test('${entry.key} leaves no queue entry or optimistic request',
          () async {
        await download();
        connection.setOffline(true);
        await expectLater(repo.requestMaterials(_job, entry.value, user),
            throwsA(isA<WorkOrderValidation>()));
        expect(await repo.queuedOperations(user), isEmpty);
        expect(await store.localMaterials(user, workId), isEmpty);
        expect((await repo.parts(user)).items.single.stock, 12);
      });
    }

    test('Creation requires a downloaded work order', () async {
      connection.setOffline(true);
      await expectLater(repo.requestMaterials(_job, _draft, user),
          throwsA(isA<WorkOrderValidation>()));
      expect(await repo.queuedOperations(user), isEmpty);
    });

    test('Creation rejects a work order which has not started', () async {
      remote.order = _job.copyWith(status: WorkOrderStatus.assigned);
      await download();
      connection.setOffline(true);
      await expectLater(repo.requestMaterials(_job, _draft, user),
          throwsA(isA<WorkOrderValidation>()));
      expect(await repo.queuedOperations(user), isEmpty);
    });

    for (final reason in ['', 'x' * 1001]) {
      test(
          'Invalid cancellation reason length ${reason.length} changes nothing',
          () async {
        await download();
        connection.setOffline(true);
        final request = await repo.requestMaterials(_job, _draft, user);
        await expectLater(repo.cancelMaterial(request, reason, user),
            throwsA(isA<WorkOrderValidation>()));
        expect(await repo.queuedOperations(user), hasLength(1));
        expect((await repo.materialDetail(request, user)).status,
            MaterialStatus.pending);
      });
    }

    test('A different requester cannot cancel a server request offline',
        () async {
      final request = _serverRequest(owner: 'other-tech');
      remote.requests = [request];
      await download();
      connection.setOffline(true);
      await expectLater(repo.cancelMaterial(request, 'Not mine', user),
          throwsA(isA<WorkOrderValidation>()));
      expect(await repo.queuedOperations(user), isEmpty);
    });

    test('A 403 cannot revive a cached material list', () async {
      await download();
      remote.materialsError = const ApiException('Forbidden', statusCode: 403);
      await expectLater(
          repo.materials(workId, user), throwsA(isA<ApiException>()));
      expect(connection.offline, isFalse);
    });

    test('A downloaded server detail is available offline only to its account',
        () async {
      final request = _serverRequest();
      remote.requests = [request];
      await repo.materialDetail(request, user);
      await reopen();
      connection.setOffline(true);
      expect(
          (await repo.materialDetail(request, user)).items.single.quantity, 2);
      await expectLater(repo.materialDetail(request, 'other-tech'),
          throwsA(isA<WorkOrderValidation>()));
    });

    test('A lost online cancel response is not converted into a queued retry',
        () async {
      remote.cancelError =
          const ApiException('Lost response', isConnectionFailure: true);
      await expectLater(repo.cancelMaterial(_serverRequest(), 'Cancel', user),
          throwsA(isA<ApiException>()));
      expect(remote.cancels, 1);
      expect(await repo.queuedOperations(user), isEmpty);
    });
  });
}
