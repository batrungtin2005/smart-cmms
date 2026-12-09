// Real HTTP/SQLite acceptance; uses fresh, labelled fixtures in the private DB.
import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:uuid/uuid.dart';
import 'package:smart_cmms_mobile/core/local/local_store.dart';
import 'package:smart_cmms_mobile/core/network/api_client.dart';
import 'package:smart_cmms_mobile/core/network/connection_monitor.dart';
import 'package:smart_cmms_mobile/features/work_orders/data/api_sync_gateway.dart';
import 'package:smart_cmms_mobile/features/work_orders/data/api_work_order_repository.dart';
import 'package:smart_cmms_mobile/features/work_orders/data/offline_work_order_repository.dart';
import 'package:smart_cmms_mobile/features/work_orders/domain/work_order.dart';
import 'support/auth_fixtures.dart';

class _LostReceipt implements SyncGateway {
  _LostReceipt(this.delegate);
  final SyncGateway delegate;
  @override
  Future<Map<String, dynamic>> send(Map<String, dynamic> envelope) async {
    await delegate.send(envelope);
    throw const ApiException('Simulated response loss after commit',
        isConnectionFailure: true);
  }
}

void main() {
  if (!const bool.fromEnvironment('MOBILE_LIVE_CONFLICT')) {
    test('Conflict Retry/Discard acceptance requires explicit opt-in', () {},
        skip: 'Prepare fresh sync fixtures, then MOBILE_LIVE_CONFLICT=true');
    return;
  }
  sqfliteFfiInit();
  late Map<String, dynamic> fixture;
  late ApiClient api;
  late ApiWorkOrderRepository remote;
  late ApiSyncGateway gateway;
  late String user, adminToken, file;
  late LocalStore store;
  late ConnectionMonitor connection;
  late OfflineWorkOrderRepository repo;
  final checks = <String>[];
  final receipts = <String, Object?>{};
  setUpAll(() async {
    final config = <String, String>{
      for (final line in File('../.env').readAsLinesSync())
        if (line.contains('=') && !line.trim().startsWith('#'))
          line.substring(0, line.indexOf('=')).trim(): line
              .substring(line.indexOf('=') + 1)
              .trim()
              .replaceAll(RegExp(r'''^['"]|['"]$'''), '')
    };
    expect(config['DB_NAME'], 'smart_cmms_mobile_dev');
    fixture = jsonDecode(File('build/verification/sync-live-fixture.json')
        .readAsStringSync()) as Map<String, dynamic>;
    expect(fixture['database'], 'smart_cmms_mobile_dev');
    final base = Uri.parse(fixture['base']);
    expect(['localhost', '127.0.0.1'], contains(base.host));
    expect(
        DateTime.now()
            .difference(DateTime.parse(fixture['createdAt']))
            .inMinutes,
        lessThan(60));
    api = ApiClient(baseUrl: base, client: http.Client());
    final tech = await api.post('auth/login', {
      'username': config['MOBILE_TECH_USERNAME'] ?? 'mobile_tech',
      'password': config['MOBILE_TECH_PASSWORD']
    }) as Map<String, dynamic>;
    final admin = await api.post('auth/login', {
      'username': 'admin',
      'password': config['DEFAULT_ADMIN_PASSWORD']
    }) as Map<String, dynamic>;
    expect(tech['user']['role']['name'], 'TECHNICIAN');
    user = tech['user']['id'];
    adminToken = admin['accessToken'];
    final tokens = MemoryTokenStore(tech['accessToken']);
    remote = ApiWorkOrderRepository(api: api, tokens: tokens);
    gateway = ApiSyncGateway(api: api, tokens: tokens);
  });
  LocalStore open() => LocalStore(
      scope: fixture['base'],
      factory: databaseFactoryFfiNoIsolate,
      databasePath: file);
  OfflineWorkOrderRepository create([SyncGateway? transport]) =>
      OfflineWorkOrderRepository(
          remote: remote,
          store: store,
          connection: connection,
          syncGateway: transport ?? gateway);
  setUp(() {
    file =
        '${Directory.systemTemp.path}/sv05-conflict-live-${const Uuid().v4()}.db';
    store = open();
    connection = ConnectionMonitor();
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
  tearDownAll(() {
    File('build/verification/conflict-retry-live-report.json')
        .writeAsStringSync(const JsonEncoder.withIndent('  ').convert({
      'checkedAt': DateTime.now().toUtc().toIso8601String(),
      'database': 'smart_cmms_mobile_dev',
      'passed': checks.length == 4,
      'checks': checks,
      'receipts': receipts,
      'realHttpApi': true,
      'realSQLite': true,
      'stockValidationStage':
          'warehouse approval; mobile requests remain PENDING'
    }));
    api.close();
  });
  Future<WorkOrder> cache(String key) async {
    var job = await remote.detail(fixture['orders'][key]['id'], user);
    job = await remote.start(job, user);
    job = await repo.detail(job.id, user);
    await repo.materials(job.id, user);
    await repo.parts(user, search: fixture['partCode']);
    connection.setOffline(true);
    return job;
  }

  Future<void> changeServer(WorkOrder job) async {
    final paused = await remote.pause(
        await remote.detail(job.id, user), 'Đối chiếu bên máy chủ SV05', user);
    await remote.start(paused, user);
  }

  Future<void> sync() async {
    connection.setOffline(false);
    await repo.synchronize(user);
  }

  Future<StockPart> part() async =>
      (await remote.parts(user, search: fixture['partCode'])).items.single;

  test(
      'Real terminal receipt is preserved while Retry creates one new material intent',
      () async {
    final job = await cache('conflict');
    final selected =
        (await repo.parts(user, search: fixture['partCode'])).items.single;
    await repo.requestMaterials(
        job,
        MaterialDraft(parts: [PartSelection(selected, 2)], notes: 'Retry SV05'),
        user);
    await changeServer(job);
    await sync();
    final old = (await store.operations(user)).single;
    expect(old.status, 'CONFLICT');
    expect(old.result!['code'], 'HTTP_409');
    final base = (await remote.detail(job.id, user)).syncSequence;
    await repo.retryOperation(user, old.uuid);
    final operations = await store.operations(user), fresh = operations.last;
    expect(operations.length, 2);
    expect(operations.first.resolved, true);
    expect(fresh.uuid, isNot(old.uuid));
    expect(fresh.status, 'SYNCED');
    expect(fresh.envelope!['expectedSequence'], base);
    expect(fresh.payload['retryOf'], old.uuid);
    expect((await remote.materials(job.id, user)).total, 1);
    expect((await part()).stock, fixture['initialStock']);
    final replay = await gateway.send(old.envelope!);
    expect(replay['status'], 'CONFLICT');
    expect(replay['replayed'], true);
    expect((await remote.materials(job.id, user)).total, 1);
    receipts['confirmedConflict'] = {
      'originalUuid': old.uuid,
      'replacementUuid': fresh.uuid
    };
    checks.add(
        'Confirmed conflict Retry uses fresh sequence/new UUID and retains the old terminal receipt; one PENDING material request, no stock deduction');
  });
  test(
      'Real committed request with lost response retries the same UUID after SQLite restart',
      () async {
    final job = await cache('lost');
    final selected =
        (await repo.parts(user, search: fixture['partCode'])).items.single;
    await repo.requestMaterials(
        job, MaterialDraft(parts: [PartSelection(selected, 1)]), user);
    await repo.close();
    repo = create(_LostReceipt(gateway));
    await sync();
    final before = (await store.operations(user)).single;
    expect(before.status, 'FAILED');
    expect(before.retryable, true);
    await repo.close();
    await store.close();
    store = open();
    repo = create();
    connection.setOffline(false);
    await repo.retryOperation(user, before.uuid);
    final after = (await store.operations(user)).single;
    expect(after.uuid, before.uuid);
    expect(after.envelope, before.envelope);
    expect(after.status, 'SYNCED');
    expect(after.result!['replayed'], true);
    expect((await remote.materials(job.id, user)).total, 1);
    receipts['lostResponse'] = {'uuid': before.uuid, 'replayed': true};
    checks.add(
        'Unknown outcome Retry preserves exact UUID/body across SQLite restart and creates no duplicate server request');
  });
  test(
      'Discard reloads actual server state and retains the rejected operation and draft',
      () async {
    final job = await cache('cancel');
    await repo.pause(job, 'Lý do vẫn cần giữ', user);
    const draft = SavedWorkDraft(
        report: CompletionDraft(
            rootCause: 'Mòn', solution: 'Giữ báo cáo đang soạn'),
        material: MaterialDraft(parts: []));
    await repo.saveDraft(user, job.id, draft);
    await changeServer(job);
    await sync();
    final old = (await store.operations(user)).single;
    expect(old.status, 'CONFLICT');
    await repo.useServerVersion(user, job.id);
    final after = (await store.operations(user)).single;
    expect(after.uuid, old.uuid);
    expect(after.resolved, true);
    expect(after.result, old.result);
    expect(after.payload['reason'], 'Lý do vẫn cần giữ');
    expect(await store.read(user, 'projection', job.id), isNull);
    expect(
        (await repo.detail(job.id, user)).status, WorkOrderStatus.inProgress);
    expect((await repo.loadDraft(user, job.id))!.report.solution,
        draft.report.solution);
    checks.add(
        'Discard refreshes real server data and preserves rejected intent, original receipt and existing draft');
  });
  test(
      'Real warehouse shortage stays HTTP 409 and never becomes a fake mobile sync conflict',
      () async {
    final requests = <MaterialRequest>[];
    for (final key in ['approve', 'chain']) {
      final job = await cache(key);
      final selected =
          (await repo.parts(user, search: fixture['partCode'])).items.single;
      await repo.requestMaterials(
          job, MaterialDraft(parts: [PartSelection(selected, 6)]), user);
      await sync();
      requests.add((await remote.materials(job.id, user)).items.single);
    }
    expect((await store.operations(user)).every((o) => o.status == 'SYNCED'),
        true);
    expect((await part()).stock, 10);
    await api.patch('material-requests/${requests.first.id}/approve', {},
        token: adminToken);
    expect((await part()).stock, 4);
    await expectLater(
        api.patch('material-requests/${requests.last.id}/approve', {},
            token: adminToken),
        throwsA(
            isA<ApiException>().having((e) => e.statusCode, 'status', 409)));
    expect((await part()).stock, 4);
    expect((await remote.materialDetail(requests.last, user)).status,
        MaterialStatus.pending);
    checks.add(
        'Stock is checked on warehouse approval: second issue returns 409, stock stays nonnegative and technician request remains PENDING');
  });
}
