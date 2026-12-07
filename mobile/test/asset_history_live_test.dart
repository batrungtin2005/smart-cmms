// Read-only HTTP/SQLite acceptance against the explicitly prepared private fixture.
import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:uuid/uuid.dart';
import 'package:smart_cmms_mobile/core/local/local_store.dart';
import 'package:smart_cmms_mobile/core/network/api_client.dart';
import 'package:smart_cmms_mobile/core/network/connection_monitor.dart';
import 'package:smart_cmms_mobile/features/assets/data/asset_repository_impl.dart';
import 'package:smart_cmms_mobile/features/assets/data/offline_asset_repository.dart';
import 'package:smart_cmms_mobile/features/assets/domain/asset_identifier.dart';
import 'support/auth_fixtures.dart';

class CountingHistoryClient extends http.BaseClient {
  final http.Client inner = http.Client();
  int calls = 0;
  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) {
    calls++;
    return inner.send(request);
  }

  @override
  void close() => inner.close();
}

void main() {
  if (!const bool.fromEnvironment('MOBILE_LIVE_ASSET_HISTORY')) {
    test('Asset history live acceptance requires explicit opt-in', () {},
        skip:
            'Run verify_asset_history_api.mjs then --dart-define=MOBILE_LIVE_ASSET_HISTORY=true');
    return;
  }
  sqfliteFfiInit();
  test(
      'Real backend QR opens complete history and SQLite restores it offline without HTTP',
      () async {
    final config = <String, String>{
      for (final line in File('../.env').readAsLinesSync())
        if (line.contains('=') && !line.trim().startsWith('#'))
          line.substring(0, line.indexOf('=')).trim(): line
              .substring(line.indexOf('=') + 1)
              .trim()
              .replaceAll(RegExp(r'''^['"]|['"]$'''), '')
    };
    expect(config['DB_NAME'], 'smart_cmms_mobile_dev');
    final fixture = jsonDecode(
        File('build/verification/asset-history-api-report.json')
            .readAsStringSync()) as Map<String, dynamic>;
    expect(fixture['database'], 'smart_cmms_mobile_dev');
    expect(fixture['passed'], isTrue);
    final base = Uri.parse(fixture['base']);
    expect(['localhost', '127.0.0.1'], contains(base.host));
    final transport = CountingHistoryClient();
    final api = ApiClient(baseUrl: base, client: transport);
    final file =
        '${Directory.systemTemp.path}/sv05-history-live-${const Uuid().v4()}.db';
    LocalStore? store;
    final connection = ConnectionMonitor();
    final checks = <String>[];
    var passed = false;
    try {
      final login = await api.post('auth/login', {
        'username': config['MOBILE_TECH_USERNAME'] ?? 'mobile_tech',
        'password': config['MOBILE_TECH_PASSWORD']
      }) as Map<String, dynamic>;
      expect(login['user']['role']['name'], 'TECHNICIAN');
      final tokens = MemoryTokenStore(login['accessToken']);
      final remote = AssetRepositoryImpl(api: api, tokens: tokens);
      var user = login['user']['id'] as String;
      LocalStore open([String? scope]) => LocalStore(
          scope: scope ?? base.toString(),
          factory: databaseFactoryFfiNoIsolate,
          databasePath: file);
      OfflineAssetRepository wrapper() => OfflineAssetRepository(
          remote: remote,
          store: store!,
          connection: connection,
          currentUserId: () async => user);
      store = open();
      var repo = wrapper();
      final identifier =
          AssetIdentifier.parse(jsonEncode(fixture['qrPayload']));
      final asset = await repo.lookup(identifier);
      final history = await repo.history(asset.id);
      expect(asset.id, fixture['assetId']);
      expect(history.totalEvents, fixture['totalEvents']);
      expect(history.totalEvents, greaterThan(5));
      expect(asset.recentHistory.length, lessThanOrEqualTo(5));
      expect(history.timeline.every((e) => e.id != null && e.title.isNotEmpty),
          isTrue);
      checks.add(
          'Flutter decodes actual backend JSON QR and full UUID history beyond the five-event preview');
      final saved = (await store.read(user, 'asset_history', asset.id))!;
      final encoded = jsonEncode(saved.data);
      expect(encoded.contains('"passwordHash"'), isFalse);
      expect(encoded.contains('"accessToken"'), isFalse);
      checks.add(
          'SQLite stores only selected history fields rather than raw user/work-order relations');
      await store.close();
      store = open();
      repo = wrapper();
      connection.setOffline(true);
      final before = transport.calls;
      final cachedAsset = await repo.lookup(identifier),
          cached = await repo.history(asset.id);
      expect(cachedAsset.cachedAt, isNotNull);
      expect(cached.fromLocalCache, isTrue);
      expect(cached.totalEvents, history.totalEvents);
      expect(
          cached.timeline.map((e) => e.id), history.timeline.map((e) => e.id));
      expect(transport.calls, before);
      checks.add(
          'After SQLite restart, QR details and complete history restore offline with zero HTTP calls');
      user = 'another-account';
      await expectLater(repo.history(asset.id), throwsA(isA<ApiException>()));
      user = login['user']['id'];
      await store.close();
      store = open('$base/other-environment');
      repo = wrapper();
      await expectLater(repo.history(asset.id), throwsA(isA<ApiException>()));
      expect(transport.calls, before);
      checks.add(
          'Offline history remains isolated by account and API environment');
      await store.close();
      store = open();
      repo = wrapper();
      connection.setOffline(false);
      tokens.token = 'invalid-history-test-token';
      await expectLater(
          repo.history(asset.id),
          throwsA(
              isA<ApiException>().having((e) => e.statusCode, 'status', 401)));
      expect(await store.read(user, 'asset_history', asset.id), isNull);
      connection.setOffline(true);
      await expectLater(repo.history(asset.id), throwsA(isA<ApiException>()));
      checks.add(
          'A real HTTP 401 removes protected history and cannot fall back to the old cache');
      passed = true;
    } finally {
      if (store != null) await store.close();
      await connection.close();
      api.close();
      for (final suffix in ['', '-wal', '-shm', '-journal']) {
        final f = File(file + suffix);
        if (await f.exists()) await f.delete();
      }
      File('build/verification/asset-history-live-report.json')
          .writeAsStringSync(const JsonEncoder.withIndent('  ').convert({
        'checkedAt': DateTime.now().toUtc().toIso8601String(),
        'database': 'smart_cmms_mobile_dev',
        'assetId': fixture['assetId'],
        'totalEvents': fixture['totalEvents'],
        'passed': passed,
        'checks': checks,
        'realFlutterRepository': true,
        'realHttpApi': true,
        'realSQLite': true
      }));
    }
  });
}
