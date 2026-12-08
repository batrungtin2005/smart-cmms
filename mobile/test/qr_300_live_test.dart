// Explicit, read-only mobile acceptance against the isolated backend dataset.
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
import 'package:smart_cmms_mobile/features/auth/data/auth_remote_data_source.dart';
import 'package:smart_cmms_mobile/features/auth/data/auth_repository_impl.dart';
import 'support/auth_fixtures.dart';

class _CountingClient extends http.BaseClient {
  final inner = http.Client();
  int requests = 0;
  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) {
    requests++;
    return inner.send(request);
  }

  @override
  void close() => inner.close();
}

void main() {
  if (!const bool.fromEnvironment('MOBILE_LIVE_QR_300')) {
    test(
        'QR 300 acceptance requires a prepared local backend and explicit opt-in',
        () {},
        skip: 'Prepare QR fixtures, then MOBILE_LIVE_QR_300=true');
    return;
  }
  sqfliteFfiInit();
  test('Technician login, all 300 real QR lookups, then SQLite reopen offline',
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
            File('build/verification/qr-300-fixture.json').readAsStringSync())
        as Map<String, dynamic>;
    expect(fixture['passed'], true);
    expect(fixture['database'], 'smart_cmms_mobile_dev');
    final rows = (fixture['assets'] as List).cast<Map<String, dynamic>>();
    expect(rows.length, 300);
    expect(rows.map((r) => r['id']).toSet().length, 300);
    expect(rows.map((r) => r['code']),
        List.generate(300, (i) => 'AST-${'${i + 1}'.padLeft(3, '0')}'));
    final base = Uri.parse(fixture['base'] as String);
    expect(['localhost', '127.0.0.1'], contains(base.host));
    final transport = _CountingClient();
    final api = ApiClient(baseUrl: base, client: transport);
    final tokens = MemoryTokenStore();
    final connection = ConnectionMonitor();
    final auth =
        AuthRepositoryImpl(remote: AuthRemoteDataSource(api), tokens: tokens);
    final path =
        '${Directory.systemTemp.path}/sv05-qr300-${const Uuid().v4()}.db';
    LocalStore? store;
    final checks = <String>[];
    final verified = <String>[];
    var offlineCount = 0;
    var passed = false;
    try {
      final username = config['MOBILE_TECH_USERNAME'] ?? 'mobile_tech';
      final password = config['MOBILE_TECH_PASSWORD'];
      expect(password, isNotNull);
      await expectLater(
          auth.signIn(username, '${password!}-incorrect'),
          throwsA(isA<ApiException>()
              .having((e) => e.statusCode, 'HTTP status', 401)));
      expect(tokens.token, isNull);
      final user = await auth.signIn(' $username ', password);
      expect(user.role, 'TECHNICIAN');
      expect(user.isActive, true);
      expect(tokens.token, isNotEmpty);
      expect((await auth.restoreSession())?.id, user.id);
      checks.add(
          'Actual mobile auth rejects a wrong password, signs in TECHNICIAN and restores /auth/me');
      final remote = AssetRepositoryImpl(api: api, tokens: tokens);
      LocalStore open() => LocalStore(
          scope: base.toString(),
          factory: databaseFactoryFfiNoIsolate,
          databasePath: path);
      OfflineAssetRepository wrap() => OfflineAssetRepository(
          remote: remote,
          store: store!,
          connection: connection,
          currentUserId: () async => user.id);
      store = open();
      var repo = wrap();
      for (final row in rows) {
        final code = row['code'] as String;
        final identifier = AssetIdentifier.parse(row['qrRawContent'] as String);
        expect(identifier.code, code);
        expect(identifier.expectedId, row['id']);
        final asset = await repo.lookup(identifier);
        expect(asset.id, row['id'], reason: code);
        expect(asset.code, code);
        expect(asset.name, row['name'], reason: 'UTF-8 name of $code');
        expect(asset.category, row['category']);
        expect(asset.status, row['status']);
        expect(asset.criticality, row['criticality']);
        expect(asset.operatingHours, row['operatingHours']);
        expect(asset.manufacturer, row['manufacturer']);
        expect(asset.model, row['model']);
        expect(asset.serialNumber, row['serialNumber']);
        expect(asset.location, row['location']);
        expect(asset.specifications, row['specifications']);
        expect(asset.recentHistory.length, lessThanOrEqualTo(5));
        verified.add(code);
        if (verified.length % 50 == 0) {
          // Only public asset codes/counts are logged, never auth responses.
          // ignore: avoid_print
          print('Flutter HTTP QR lookups: ${verified.length}/300');
        }
      }
      checks.add(
          'All 300 backend JSON QRs decode and actual mobile lookups match database details, UTF-8 and numeric fields');
      for (final code in [
        'AST-001',
        'AST-005',
        'AST-006',
        'AST-150',
        'AST-300'
      ]) {
        final row = rows.firstWhere((r) => r['code'] == code);
        final imageEndpoint = await api.get('assets/${row['id']}/qr-code',
            token: tokens.token) as Map<String, dynamic>;
        expect(AssetIdentifier.parse(imageEndpoint['qrRawContent']).expectedId,
            row['id']);
        final manual = await remote.lookup(AssetIdentifier.parse(code));
        expect(manual.id, row['id']);
        final history = await repo.history(manual.id);
        expect(history.assetId, manual.id);
      }
      checks.add(
          'Repeated live QR, manual lookup and full history agree for five representative devices');
      await expectLater(
          remote.lookup(AssetIdentifier.parse('AST-SV05-MISSING-300')),
          throwsA(isA<ApiException>()
              .having((e) => e.statusCode, 'HTTP status', 404)));
      final wrong =
          jsonDecode(rows.first['qrRawContent']) as Map<String, dynamic>;
      wrong['assetId'] = rows.last['id'];
      await expectLater(remote.lookup(AssetIdentifier.parse(jsonEncode(wrong))),
          throwsA(isA<ApiException>()));
      checks.add(
          'Unknown codes return 404 and a mismatched code/UUID label cannot display another device');
      await store.close();
      store = open();
      repo = wrap();
      connection.setOffline(true);
      final beforeOffline = transport.requests;
      for (final row in rows) {
        final cached = await repo
            .lookup(AssetIdentifier.parse(row['qrRawContent'] as String));
        expect(cached.id, row['id']);
        expect(cached.name, row['name']);
        expect(cached.cachedAt, isNotNull);
        offlineCount++;
      }
      expect(transport.requests, beforeOffline);
      checks.add(
          'After reopening real SQLite, all 300 devices restore offline with zero HTTP requests');
      await auth.signOut();
      expect(tokens.token, isNull);
      passed = true;
    } finally {
      if (store != null) await store.close();
      await connection.close();
      api.close();
      for (final suffix in ['', '-wal', '-shm', '-journal']) {
        final file = File(path + suffix);
        if (await file.exists()) await file.delete();
      }
      File('build/verification/qr-300-live-report.json')
          .writeAsStringSync(const JsonEncoder.withIndent('  ').convert({
        'checkedAt': DateTime.now().toUtc().toIso8601String(),
        'passed': passed,
        'database': 'smart_cmms_mobile_dev',
        'onlineCount': verified.length,
        'offlineCount': offlineCount,
        'codes': verified,
        'checks': checks,
        'realFlutterAuthRepository': true,
        'realHttp': true,
        'realSQLite': true,
        'physicalCameraTested': false,
      }));
    }
  }, timeout: const Timeout(Duration(minutes: 10)));
}
