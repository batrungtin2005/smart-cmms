import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:path/path.dart' as path;
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:uuid/uuid.dart';
import 'package:smart_cmms_mobile/core/local/local_store.dart';
import 'package:smart_cmms_mobile/core/local/local_operation.dart';
import 'package:smart_cmms_mobile/core/network/api_client.dart';
import 'package:smart_cmms_mobile/core/network/connection_monitor.dart';
import 'package:smart_cmms_mobile/features/work_orders/data/api_sync_gateway.dart';
import 'package:smart_cmms_mobile/features/work_orders/data/offline_work_order_repository.dart';
import 'package:smart_cmms_mobile/features/work_orders/data/work_order_codec.dart';
import 'package:smart_cmms_mobile/features/work_orders/domain/work_order.dart';
import 'support/auth_fixtures.dart';
import 'support/work_order_fixtures.dart';

class RecordingGateway implements SyncGateway {
  final sent = <Map<String, dynamic>>[];
  Future<Map<String, dynamic>> Function(Map<String, dynamic> op)? hook;
  @override
  Future<Map<String, dynamic>> send(Map<String, dynamic> op) async {
    sent.add(jsonDecode(jsonEncode(op)) as Map<String, dynamic>);
    if (hook != null) return hook!(op);
    return {
      'operationUuid': op['operationUuid'],
      'targetId': op['targetId'],
      'status': 'SYNCED',
      'retryable': false,
      'sequence': sent.length + 1,
      'data': {'requestId': 'c1111111-2222-4333-8444-555555555555'}
    };
  }
}

void main() {
  sqfliteFfiInit();
  late LocalStore store;
  late ConnectionMonitor connection;
  late FakeWorkOrderRepository remote;
  late RecordingGateway gateway;
  late OfflineWorkOrderRepository repo;
  late String file;
  final user = technician.id;
  const report = CompletionDraft(
      rootCause: 'Vòng bi mòn', solution: 'Thay vòng bi và kiểm tra');
  LocalStore open() => LocalStore(
      scope: 'api', factory: databaseFactoryFfiNoIsolate, databasePath: file);
  OfflineWorkOrderRepository create() => OfflineWorkOrderRepository(
      remote: remote,
      store: store,
      connection: connection,
      syncGateway: gateway);
  setUp(() {
    file = path.join(
        Directory.systemTemp.path, 'sv05-sync-${const Uuid().v4()}.db');
    store = open();
    connection = ConnectionMonitor();
    remote = FakeWorkOrderRepository();
    gateway = RecordingGateway();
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
  Future<WorkOrder> download({bool legacy = false}) async {
    final list = await repo.assigned(user);
    final job = await repo.detail(list.items.first.id, user);
    await repo.materials(job.id, user);
    await repo.parts(user);
    await store.put(user, 'order', job.id,
        encodeOrder(job.copyWith(syncSequence: legacy ? null : 1)));
    connection.setOffline(true);
    return repo.detail(job.id, user);
  }

  Future<void> sync() async {
    connection.setOffline(false);
    await repo.synchronize(user);
  }

  test(
      'SQLite version 1 upgrades in place without losing pending UUIDs or cache',
      () async {
    await store.close();
    final old = await databaseFactoryFfiNoIsolate.openDatabase(file,
        options: OpenDatabaseOptions(
            version: 1,
            onCreate: (db, version) async {
              await db.execute(
                  'CREATE TABLE cache (account TEXT NOT NULL,kind TEXT NOT NULL,key TEXT NOT NULL,data TEXT NOT NULL,saved_at TEXT NOT NULL,PRIMARY KEY(account,kind,key))');
              await db.execute(
                  "CREATE TABLE operations (sequence INTEGER PRIMARY KEY AUTOINCREMENT,account TEXT NOT NULL,uuid TEXT NOT NULL UNIQUE,type TEXT NOT NULL,target_id TEXT NOT NULL,payload TEXT NOT NULL,created_at TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PENDING',error TEXT)");
            }));
    final uuid = const Uuid().v4();
    await old.insert('operations', {
      'account': jsonEncode(['api', user]),
      'uuid': uuid,
      'type': 'START_WORK_ORDER',
      'target_id': workId,
      'payload': '{}',
      'created_at': DateTime.now().toUtc().toIso8601String()
    });
    await old.close();
    store = open();
    repo = create();
    expect((await store.operations(user)).single.uuid, uuid);
    expect((await store.operations(user)).single.envelope, isNull);
    expect(await (await store.database).getVersion(), 2);
  });

  test('A temporarily failing Work Order does not block independent work',
      () async {
    final job = await download();
    await repo.start(job, user);
    final list = await remote.assigned(user);
    final other = await remote.detail(
        list.items.firstWhere((w) => w.id != job.id).id, user);
    await store.enqueue(
        user,
        LocalOperation(
            uuid: const Uuid().v4(),
            type: 'START_WORK_ORDER',
            targetId: other.id,
            payload: {'baseSequence': 1},
            createdAt: DateTime.now().toUtc()),
        encodeOrder(other.copyWith(pendingSync: true)));
    gateway.hook = (op) async => op['targetId'] == job.id
        ? {
            'operationUuid': op['operationUuid'],
            'status': 'FAILED',
            'retryable': true
          }
        : {
            'operationUuid': op['operationUuid'],
            'targetId': op['targetId'],
            'status': 'SYNCED',
            'retryable': false,
            'sequence': 2
          };
    await sync();
    expect(gateway.sent.length, 2);
    expect((await store.operations(user)).map((o) => o.status),
        ['FAILED', 'SYNCED']);
  });

  test(
      'Ordered start pause resume complete uses exact server contract and reconciles cache',
      () async {
    var job = await download();
    job = await repo.start(job, user);
    job = await repo.pause(job, 'Chờ dụng cụ', user);
    job = await repo.start(job, user);
    await repo.complete(job, report, user);
    await sync();
    expect(gateway.sent.length, 4);
    expect(gateway.sent.first['expectedSequence'], 1);
    expect(gateway.sent.first['payload'], isEmpty);
    expect(gateway.sent[1]['dependsOn'], gateway.sent.first['operationUuid']);
    expect(gateway.sent.last['payload'], {
      'rootCause': report.rootCause,
      'solution': report.solution,
      'completionNotes': ''
    });
    expect((await store.operations(user)).every((o) => o.status == 'SYNCED'),
        isTrue);
    expect(await store.read(user, 'projection', job.id), isNull);
    expect((await repo.detail(job.id, user)).pendingSync, isFalse);
  });
  test(
      'Offline material cancellation references request operation UUID, not local request ID',
      () async {
    var job = await download();
    job = await repo.start(job, user);
    final part = (await repo.parts(user)).items.first;
    final request = await repo.requestMaterials(
        job, MaterialDraft(parts: [PartSelection(part, 2)]), user);
    await repo.cancelMaterial(request, 'Không cần nữa', user);
    await repo.complete(job, report, user);
    await sync();
    final material = gateway.sent[1], cancel = gateway.sent[2];
    expect((material['payload'] as Map).keys, ['items', 'notes']);
    expect(cancel['payload'], {
      'requestOperationUuid': material['operationUuid'],
      'reason': 'Không cần nữa'
    });
    expect(await store.localMaterials(user, job.id), isEmpty);
    expect(remote.materialCreates, 0);
  });
  test(
      'Lost response survives restart; retry keeps identical UUID, time, payload and version',
      () async {
    final job = await download();
    await repo.start(job, user);
    gateway.hook = (_) async =>
        throw const ApiException('Lost response', isConnectionFailure: true);
    await sync();
    expect((await store.operations(user)).single.status, 'FAILED');
    final original = jsonEncode(gateway.sent.single);
    await repo.close();
    await store.close();
    store = open();
    repo = create();
    await store.put(
        user, 'order', job.id, encodeOrder(job.copyWith(syncSequence: 99)));
    gateway.hook = null;
    await sync();
    expect(jsonEncode(gateway.sent.last), original);
    expect((await store.operations(user)).single.status, 'SYNCED');
  });
  test(
      'Temporary failure never submits a dependent operation until parent succeeds',
      () async {
    var job = await download();
    job = await repo.start(job, user);
    await repo.pause(job, 'Chờ vật tư', user);
    gateway.hook = (op) async => {
          'operationUuid': op['operationUuid'],
          'status': 'FAILED',
          'code': 'TEMPORARY_FAILURE',
          'retryable': true
        };
    await sync();
    expect(gateway.sent.length, 1);
    expect((await store.operations(user)).map((o) => o.status),
        ['FAILED', 'PENDING']);
    await expectLater(repo.useServerVersion(user, job.id),
        throwsA(isA<WorkOrderValidation>()));
    gateway.hook = null;
    await sync();
    expect((await store.operations(user)).every((o) => o.status == 'SYNCED'),
        isTrue);
    expect(
        gateway.sent[1]['operationUuid'], gateway.sent.first['operationUuid']);
  });
  test(
      'Conflict blocks descendants and new writes; user can retain history and reload server',
      () async {
    var job = await download();
    job = await repo.start(job, user);
    await repo.complete(job, report, user);
    gateway.hook = (op) async => {
          'operationUuid': op['operationUuid'],
          'status': 'CONFLICT',
          'code': 'HTTP_409',
          'retryable': false
        };
    await sync();
    expect(gateway.sent.length, 1);
    expect((await store.operations(user)).every((o) => o.status == 'CONFLICT'),
        isTrue);
    await expectLater(
        repo.pause(job, 'Thử tiếp', user), throwsA(isA<WorkOrderValidation>()));
    await repo.useServerVersion(user, job.id);
    expect((await store.operations(user)).every((o) => o.resolved), isTrue);
    expect((await store.operations(user)).last.payload['solution'],
        report.solution);
    expect(await store.read(user, 'projection', job.id), isNull);
  });
  test('Legacy queue without base version is never guessed or silently sent',
      () async {
    final job = await download(legacy: true);
    await repo.start(job, user);
    await sync();
    expect(gateway.sent, isEmpty);
    expect((await store.operations(user)).single.result!['code'],
        'MISSING_BASE_SEQUENCE');
    await repo.useServerVersion(user, job.id);
    expect((await store.operations(user)).single.resolved, isTrue);
  });
  test(
      'Expired authentication leaves durable pending intent and halts transmission',
      () async {
    final job = await download();
    await repo.start(job, user);
    gateway.hook =
        (_) async => throw const ApiException('Expired', statusCode: 401);
    connection.setOffline(false);
    await expectLater(repo.synchronize(user), throwsA(isA<ApiException>()));
    expect((await store.operations(user)).single.status, 'PENDING');
    expect((await store.operations(user)).single.envelope, isNotNull);
  });
  test('Concurrent manual sync attempts share one request', () async {
    final job = await download();
    await repo.start(job, user);
    final completer = Completer<Map<String, dynamic>>();
    gateway.hook = (_) => completer.future;
    connection.setOffline(false);
    final one = repo.synchronize(user), two = repo.synchronize(user);
    while (gateway.sent.isEmpty) {
      await Future<void>.delayed(const Duration(milliseconds: 1));
    }
    completer.complete({
      'operationUuid': gateway.sent.single['operationUuid'],
      'targetId': job.id,
      'status': 'SYNCED',
      'retryable': false,
      'sequence': 2
    });
    await Future.wait([one, two]);
    expect(gateway.sent.length, 1);
    expect(repo.syncing, isFalse);
  });
  test('Automatic retries respect backoff; manual sync can retry immediately',
      () async {
    final job = await download();
    await repo.start(job, user);
    gateway.hook = (op) async => {
          'operationUuid': op['operationUuid'],
          'status': 'FAILED',
          'retryable': true
        };
    await sync();
    await repo.synchronize(user, manual: false);
    expect(gateway.sent.length, 1);
    await repo.synchronize(user);
    expect(gateway.sent.length, 2);
  });
  test('Gateway rejects malformed or mismatched receipts even with HTTP 200',
      () async {
    final tokens = MemoryTokenStore()..token = 'token';
    final api = ApiClient(
        baseUrl: Uri.parse('http://localhost/api/v1'),
        client: MockClient((request) async {
          expect(request.url.path, '/api/v1/sync/batch');
          expect(request.headers['Authorization'], 'Bearer token');
          expect((jsonDecode(request.body)['operations'] as List).length, 1);
          return http.Response(
              jsonEncode({
                'success': true,
                'data': {
                  'results': [
                    {
                      'operationUuid': 'wrong',
                      'status': 'SYNCED',
                      'retryable': false
                    }
                  ]
                }
              }),
              200);
        }));
    await expectLater(
        ApiSyncGateway(api: api, tokens: tokens)
            .send({'operationUuid': 'expected'}),
        throwsA(isA<ApiException>()));
    api.close();
  });
}
