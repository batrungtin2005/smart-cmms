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
}
