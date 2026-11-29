// Opt-in integration of the actual Flutter repository, SQLite and SV03 HTTP API.
// Creates no fixtures itself; run prepare_sync_fixture.mjs against the private DB.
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

class DropFirstReceipt implements SyncGateway {
  DropFirstReceipt(this.delegate);
  final SyncGateway delegate;
  @override
  Future<Map<String, dynamic>> send(Map<String, dynamic> envelope) async {
    await delegate.send(envelope);
    throw const ApiException('Simulated lost response after server commit',
        isConnectionFailure: true);
  }
}

void main() {
  if (!const bool.fromEnvironment('MOBILE_LIVE_SYNC')) {
    test('Live sync acceptance requires explicit opt-in', () {},
        skip:
            'Run prepare_sync_fixture.mjs then --dart-define=MOBILE_LIVE_SYNC=true');
    return;
  }
  sqfliteFfiInit();
  late Map<String, dynamic> fixture;
  late ApiClient api;
  late ApiWorkOrderRepository remote;
  late ApiSyncGateway gateway;
  late LocalStore store;
  late ConnectionMonitor connection;
  late OfflineWorkOrderRepository repo;
  late String user, adminToken, file;
  final checks = <String>[];
  const report = CompletionDraft(
      rootCause: 'Vòng bi mòn',
      solution: 'Thay vòng bi và chạy thử',
      notes: 'Kiểm thử đồng bộ thật SV05');
  Map<String, String> env() => {
        for (final line in File('../.env').readAsLinesSync())
          if (line.trim().isNotEmpty &&
              !line.trim().startsWith('#') &&
              line.contains('='))
            line.substring(0, line.indexOf('=')).trim(): line
                .substring(line.indexOf('=') + 1)
                .trim()
                .replaceAll(RegExp(r'''^['"]|['"]$'''), '')
      };
  setUpAll(() async {
    final config = env();
    expect(config['DB_NAME'], 'smart_cmms_mobile_dev');
    fixture = jsonDecode(File('build/verification/sync-live-fixture.json')
        .readAsStringSync()) as Map<String, dynamic>;
    expect(fixture['database'], 'smart_cmms_mobile_dev');
    expect(
        ['localhost', '127.0.0.1'], contains(Uri.parse(fixture['base']).host));
    expect(
        DateTime.now()
            .difference(DateTime.parse(fixture['createdAt']))
            .inMinutes,
        lessThan(30),
        reason: 'Create fresh fixtures for every run.');
    api = ApiClient(baseUrl: Uri.parse(fixture['base']), client: http.Client());
    final tech = await api.post('auth/login', {
      'username': config['MOBILE_TECH_USERNAME'] ?? 'mobile_tech',
      'password': config['MOBILE_TECH_PASSWORD']
    }) as Map<String, dynamic>;
    final admin = await api.post('auth/login', {
      'username': 'admin',
      'password': config['DEFAULT_ADMIN_PASSWORD']
    }) as Map<String, dynamic>;
    user = tech['user']['id'];
    expect(user, fixture['technicianId']);
    adminToken = admin['accessToken'];
    final tokens = MemoryTokenStore(tech['accessToken']);
    remote = ApiWorkOrderRepository(api: api, tokens: tokens);
    gateway = ApiSyncGateway(api: api, tokens: tokens);
  });
  OfflineWorkOrderRepository create([SyncGateway? transport]) =>
      OfflineWorkOrderRepository(
          remote: remote,
          store: store,
          connection: connection,
          syncGateway: transport ?? gateway);
  LocalStore open() => LocalStore(
      scope: fixture['base'],
      factory: databaseFactoryFfiNoIsolate,
      databasePath: file);
  setUp(() {
    file = '${Directory.systemTemp.path}/sv05-live-${const Uuid().v4()}.db';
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
    File('build/verification/sync-live-report.json')
        .writeAsStringSync(const JsonEncoder.withIndent('  ').convert({
      'checkedAt': DateTime.now().toUtc().toIso8601String(),
      'database': 'smart_cmms_mobile_dev',
      'checks': checks,
      'passed': checks.length == 6,
      'mobileRepository': true,
      'realHttpApi': true,
      'realSQLite': true
    }));
    api.close();
  });
  Future<WorkOrder> cache(String name) async {
    final job = await repo.detail(fixture['orders'][name]['id'], user);
    expect(job.syncSequence, isNotNull);
    await repo.materials(job.id, user);
    await repo.parts(user, search: fixture['partCode']);
    connection.setOffline(true);
    return job;
  }

  Future<void> sync() async {
    connection.setOffline(false);
    await repo.synchronize(user);
  }

  Future<void> synced() async => expect(
      (await store.operations(user)).every((o) => o.status == 'SYNCED'),
      isTrue);
  Future<int> stock() async =>
      (await repo.parts(user, search: fixture['partCode'])).items.single.stock;
  void pass(String name) {
    checks.add(name);
  }

  test(
      'Live ordered offline status chain persists completion and repair time on server',
      () async {
    var job = await cache('chain');
    job = await repo.start(job, user);
    job = await repo.pause(job, 'Chờ kiểm tra', user);
    job = await repo.start(job, user);
    await repo.complete(job, report, user);
    await sync();
    await synced();
    final server = await remote.detail(job.id, user);
    expect(server.status, WorkOrderStatus.completed);
    expect(server.solution, report.solution);
    expect(server.actualHours, greaterThanOrEqualTo(0));
    expect((await repo.detail(job.id, user)).pendingSync, isFalse);
    pass('Offline start/pause/resume/complete with server-calculated duration');
  });
  test(
      'Live offline material create/cancel mapping completes without stock deduction',
      () async {
    var job = await cache('cancel');
    job = await repo.start(job, user);
    final part =
        (await repo.parts(user, search: fixture['partCode'])).items.single;
    final request = await repo.requestMaterials(
        job, MaterialDraft(parts: [PartSelection(part, 2)]), user);
    await repo.cancelMaterial(request, 'Không cần dùng nữa', user);
    await repo.complete(job, report, user);
    await sync();
    await synced();
    expect((await remote.materials(job.id, user)).items.single.status,
        MaterialStatus.cancelled);
    expect(await stock(), fixture['initialStock']);
    expect(
        (await remote.detail(job.id, user)).status, WorkOrderStatus.completed);
    pass(
        'Material operation UUID mapping, cancellation and no local stock deduction');
  });
  test(
      'Live duplicate material sync cannot create duplicate request or double issue stock',
      () async {
    var job = await cache('approve');
    job = await repo.start(job, user);
    final part =
        (await repo.parts(user, search: fixture['partCode'])).items.single;
    await repo.requestMaterials(
        job, MaterialDraft(parts: [PartSelection(part, 2)]), user);
    await sync();
    await synced();
    expect(await stock(), fixture['initialStock']);
    final operation = (await store.operations(user)).last;
    expect((await gateway.send(operation.envelope!))['replayed'], isTrue);
    final requests = await remote.materials(job.id, user);
    expect(requests.total, 1);
    final id = requests.items.single.id;
    await api.patch('material-requests/$id/approve', {}, token: adminToken);
    await expectLater(
        api.patch('material-requests/$id/approve', {}, token: adminToken),
        throwsA(isA<ApiException>()));
    expect(await stock(), (fixture['initialStock'] as int) - 2);
    job = await repo.detail(job.id, user);
    await repo.materials(job.id, user);
    connection.setOffline(true);
    await repo.complete(job, report, user);
    await sync();
    await synced();
    expect((await remote.detail(job.id, user)).parts.single.quantity, 2);
    expect(await stock(), (fixture['initialStock'] as int) - 2);
    pass(
        'Idempotent material request, approval once, completion without double stock issue');
  });
  test(
      'Live committed operation with lost response replays same UUID after SQLite restart',
      () async {
    final job = await cache('lost');
    await repo.start(job, user);
    await repo.close();
    repo = create(DropFirstReceipt(gateway));
    await sync();
    final before = (await store.operations(user)).single;
    expect(before.status, 'FAILED');
    final sequence = (await remote.detail(job.id, user)).syncSequence;
    await repo.close();
    await store.close();
    store = open();
    repo = create();
    await sync();
    await synced();
    final after = (await store.operations(user)).single;
    expect(after.uuid, before.uuid);
    expect(after.envelope, before.envelope);
    expect(after.result!['replayed'], isTrue);
    expect((await remote.detail(job.id, user)).syncSequence, sequence);
    pass(
        'Lost response and process restart replay one UUID without repeating the server mutation');
  });
  test(
      'Live server change produces conflict; explicit reconciliation permits a new intent',
      () async {
    var job = await cache('conflict');
    job = await repo.start(job, user);
    await repo.pause(job, 'Chờ xử lý', user);
    final original = await remote.detail(job.id, user);
    await remote.start(original, user);
    await sync();
    expect((await store.operations(user)).every((o) => o.status == 'CONFLICT'),
        isTrue);
    await repo.useServerVersion(user, job.id);
    expect((await store.operations(user)).every((o) => o.resolved), isTrue);
    job = await repo.detail(job.id, user);
    expect(job.pendingSync, isFalse);
    connection.setOffline(true);
    await repo.pause(job, 'Đã đối chiếu với máy chủ', user);
    await sync();
    expect((await store.operations(user)).last.status, 'SYNCED');
    expect((await remote.detail(job.id, user)).status, WorkOrderStatus.onHold);
    pass(
        'Stale version conflict, explicit server reconciliation and a fresh independent operation');
  });
  test(
      'Live reassignment refuses old technician intent and removes revoked cached work',
      () async {
    if (fixture['otherTechnicianId'] == null) return;
    final job = await cache('reassigned');
    await repo.start(job, user);
    await api.patch('work-orders/${job.id}/assign',
        {'assignedTechnicianId': fixture['otherTechnicianId']},
        token: adminToken);
    await sync();
    expect((await store.operations(user)).single.status, 'CONFLICT');
    await repo.useServerVersion(user, job.id);
    expect(await store.read(user, 'order', job.id), isNull);
    expect((await store.operations(user)).single.resolved, isTrue);
    pass('Reassignment conflict and removal of revoked offline data');
  });
}
