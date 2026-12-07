import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:uuid/uuid.dart';
import 'package:smart_cmms_mobile/core/local/local_store.dart';
import 'package:smart_cmms_mobile/core/network/api_client.dart';
import 'package:smart_cmms_mobile/core/network/connection_monitor.dart';
import 'package:smart_cmms_mobile/features/assets/data/asset_repository_impl.dart';
import 'package:smart_cmms_mobile/features/assets/data/asset_history_codec.dart';
import 'package:smart_cmms_mobile/features/assets/data/offline_asset_repository.dart';
import 'package:smart_cmms_mobile/features/assets/domain/asset_history.dart';
import 'package:smart_cmms_mobile/features/assets/domain/asset_identifier.dart';
import 'package:smart_cmms_mobile/features/assets/presentation/asset_history_controller.dart';
import 'support/asset_fixtures.dart';
import 'support/asset_history_fixtures.dart';
import 'support/auth_fixtures.dart';

void main() {
  group('SV02 full history API contract', () {
    late MemoryTokenStore tokens;
    late ApiClient api;
    setUp(() => tokens = MemoryTokenStore('history-token'));
    AssetRepositoryImpl repository(
        Future<http.Response> Function(http.Request) respond) {
      api = ApiClient(
          baseUrl: Uri.parse('http://localhost/api/v1'),
          client: MockClient(respond));
      addTearDown(api.close);
      return AssetRepositoryImpl(api: api, tokens: tokens);
    }

    test(
        'Reads full timeline by UUID with Bearer token, not the five-entry preview',
        () async {
      final repo = repository((request) async {
        expect(request.url.path, '/api/v1/assets/$assetId/history');
        expect(request.headers['Authorization'], 'Bearer history-token');
        expect(request.method, 'GET');
        return success(historyJson());
      });
      final history = await repo.history(assetId);
      expect(history.totalEvents, 8);
      expect(history.timeline.first.title, 'Bảo trì lần 8');
      expect(history.timeline.first.workOrderCode, 'WO-HISTORY-7');
      expect(history.timeline.first.performedBy, 'Kỹ thuật viên bảo trì');
      expect(history.timeline.first.actualRepairTimeHours, 2.5);
      expect(history.timeline.first.partsReplaced.single.quantity, 2);
      expect(history.metrics.mttrHours, 2.5);
      expect(history.fromLocalCache, isFalse,
          reason: 'Redis cache is not phone offline cache.');
      final stored = jsonEncode(encodeAssetHistory(history));
      expect(stored, isNot(contains('must-not-cache-secret')));
      expect(stored, isNot(contains('passwordHash')));
      expect(stored, isNot(contains('privateField')));
    });
    test('Empty history keeps nullable MTTR rather than inventing events',
        () async {
      final repo = repository((_) async => success(historyJson(count: 0)));
      final history = await repo.history(assetId);
      expect(history.timeline, isEmpty);
      expect(history.metrics.mttrHours, isNull);
    });
    test('Missing token stops before HTTP', () async {
      tokens.token = null;
      final repo =
          repository((_) async => throw StateError('Unexpected network'));
      await expectLater(
          repo.history(assetId),
          throwsA(
              isA<ApiException>().having((e) => e.statusCode, 'status', 401)));
    });
    for (final code in [401, 403, 404, 503]) {
      test('HTTP $code remains an error, never an empty success', () async {
        final repo = repository((_) async => failure(code));
        await expectLater(
            repo.history(assetId),
            throwsA(isA<ApiException>()
                .having((e) => e.statusCode, 'status', code)));
      });
    }
    final corruptions = <String, void Function(Map<String, dynamic>)>{
      'wrong response asset': (j) => j['assetId'] = 'another-device',
      'wrong event asset': (j) =>
          j['historyTimeline'][0]['assetId'] = 'another-device',
      'truncated count': (j) => j['totalEvents'] = 20,
      'invalid timeline': (j) => j['historyTimeline'] = {},
      'NaN hours': (j) => j['metricsSummary']['totalRepairHours'] = 'NaN',
      'negative downtime': (j) => j['historyTimeline'][0]['downtimeHours'] = -1,
      'duplicate event ID': (j) =>
          j['historyTimeline'][1]['id'] = j['historyTimeline'][0]['id'],
      'invalid part quantity': (j) =>
          j['historyTimeline'][0]['partsReplaced'][0]['quantity'] = 0,
    };
    for (final corruption in corruptions.entries) {
      test('Rejects ${corruption.key}', () async {
        final json = historyJson();
        corruption.value(json);
        final repo = repository((_) async => success(json));
        await expectLater(repo.history(assetId), throwsA(isA<ApiException>()));
      });
    }
  });

  group('Durable full history cache', () {
    sqfliteFfiInit();
    late String file, user;
    late LocalStore store;
    late ConnectionMonitor connection;
    late FakeAssetRepository remote;
    late OfflineAssetRepository repo;
    LocalStore open([String scope = 'test-api']) => LocalStore(
        scope: scope, factory: databaseFactoryFfiNoIsolate, databasePath: file);
    OfflineAssetRepository create() => OfflineAssetRepository(
        remote: remote,
        store: store,
        connection: connection,
        currentUserId: () async => user);
    setUp(() {
      file =
          '${Directory.systemTemp.path}/sv05-history-${const Uuid().v4()}.db';
      user = technician.id;
      store = open();
      connection = ConnectionMonitor();
      remote = FakeAssetRepository()
        ..historyResult = decodeAssetHistory(historyJson(), assetId);
      repo = create();
    });
    tearDown(() async {
      await store.close();
      await connection.close();
      for (final suffix in ['', '-wal', '-shm', '-journal']) {
        final f = File(file + suffix);
        if (await f.exists()) await f.delete();
      }
    });
    test('Full history survives close/reopen and account/environment isolation',
        () async {
      await repo.history(assetId);
      await store.close();
      store = open();
      repo = create();
      connection.setOffline(true);
      final cached = await repo.history(assetId);
      expect(cached.totalEvents, 8);
      expect(cached.fromLocalCache, isTrue);
      expect(cached.timeline.first.partsReplaced.single.name, 'Vòng bi');
      expect(remote.historyCalls, 1);
      user = 'another-account';
      await expectLater(repo.history(assetId), throwsA(isA<ApiException>()));
      user = technician.id;
      await store.close();
      store = open('other-api');
      repo = create();
      await expectLater(repo.history(assetId), throwsA(isA<ApiException>()));
    });
    test('Transport failure uses downloaded history and marks offline',
        () async {
      await repo.history(assetId);
      remote.historyError =
          const ApiException('Disconnected', isConnectionFailure: true);
      expect((await repo.history(assetId)).fromLocalCache, isTrue);
      expect(connection.offline, isTrue);
    });
    test('A preview cache is never presented as the complete history',
        () async {
      await repo.lookup(AssetIdentifier.parse('AST-001'));
      connection.setOffline(true);
      await expectLater(
          repo.history(assetId),
          throwsA(isA<ApiException>().having((e) => e.message, 'message',
              contains('Chưa tải lịch sử đầy đủ'))));
      expect((await repo.lookup(AssetIdentifier.parse('AST-001'))).id, assetId);
    });
    for (final code in [401, 403, 404]) {
      test('History HTTP $code evicts protected cache and never falls back',
          () async {
        await repo.history(assetId);
        remote.historyError = ApiException('Denied', statusCode: code);
        await expectLater(repo.history(assetId), throwsA(isA<ApiException>()));
        expect(await store.read(user, 'asset_history', assetId), isNull);
        connection.setOffline(true);
        await expectLater(repo.history(assetId), throwsA(isA<ApiException>()));
      });
    }
    test(
        'Server error keeps cache for later, but does not hide the HTTP failure',
        () async {
      await repo.history(assetId);
      remote.historyError = const ApiException('Server error', statusCode: 500);
      await expectLater(repo.history(assetId), throwsA(isA<ApiException>()));
      expect(await store.read(user, 'asset_history', assetId), isNotNull);
      expect(connection.offline, isFalse);
    });
    test('Revoked inspection clears both the preview and full history cache',
        () async {
      await repo.lookup(AssetIdentifier.parse('AST-001'));
      await repo.history(assetId);
      remote.error = const ApiException('Denied', statusCode: 403);
      await expectLater(repo.lookup(AssetIdentifier.parse('AST-001')),
          throwsA(isA<ApiException>()));
      expect(await store.read(user, 'asset_history', assetId), isNull);
    });
    test(
        'Account change during HTTP cannot display or cache a previous session response',
        () async {
      final pending = Completer<AssetMaintenanceHistory>();
      remote.pendingHistory = pending.future;
      final future = repo.history(assetId);
      while (remote.historyCalls == 0) {
        await Future<void>.delayed(Duration.zero);
      }
      user = 'another-user';
      final expected = expectLater(future, throwsA(isA<ApiException>()));
      pending.complete(decodeAssetHistory(historyJson(), assetId));
      await expected;
      expect(await store.read(technician.id, 'asset_history', assetId), isNull);
    });
  });

  test('History controller retries independently and clears denied data',
      () async {
    final repo = FakeAssetRepository();
    final controller = AssetHistoryController(repo, assetId);
    addTearDown(controller.dispose);
    repo.historyError = const ApiException('Failed', statusCode: 500);
    await controller.load();
    expect(controller.error, 'Failed');
    expect(controller.history, isNull);
    repo.historyError = null;
    await controller.load(refresh: true);
    expect(controller.history, isNotNull);
    repo.historyError = const ApiException('Failed refresh', statusCode: 500);
    await controller.load(refresh: true);
    expect(controller.history, isNotNull);
    expect(controller.error, 'Failed refresh');
    repo.historyError = const ApiException('Expired', statusCode: 401);
    await controller.load();
    expect(controller.sessionExpired, isTrue);
    expect(controller.history, isNull);
  });
  test(
      'Disposed history controller ignores its late response and duplicate loads',
      () async {
    final pending = Completer<AssetMaintenanceHistory>();
    final repo = FakeAssetRepository()..pendingHistory = pending.future;
    final controller = AssetHistoryController(repo, assetId);
    final first = controller.load();
    await controller.load();
    expect(repo.historyCalls, 1);
    controller.dispose();
    pending.complete(decodeAssetHistory(historyJson(), assetId));
    await first;
    expect(controller.history, isNull);
  });
}
