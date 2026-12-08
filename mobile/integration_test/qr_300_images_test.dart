// Decode actual backend PNGs with the app's native scanner on Android/iOS.
// This deliberately tests image decoding, not physical camera focus/lighting.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:smart_cmms_mobile/features/assets/domain/asset_identifier.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('Native scanner decodes all 300 backend QR PNGs', (tester) async {
    const fixturePath = String.fromEnvironment('QR_300_FIXTURE',
        defaultValue:
            '/data/user/0/com.example.smart_cmms_mobile/cache/sv05-qr-300-fixture.json');
    final fixture = jsonDecode(await File(fixturePath).readAsString())
        as Map<String, dynamic>;
    expect(fixture['passed'], true);
    expect(fixture['database'], 'smart_cmms_mobile_dev');
    final assets = (fixture['assets'] as List).cast<Map<String, dynamic>>();
    expect(assets.length, 300);
    expect(assets.map((r) => r['code']).toSet().length, 300);
    expect(assets.map((r) => r['id']).toSet().length, 300);
    final scanner = MobileScannerController(
        autoStart: false, formats: const [BarcodeFormat.qrCode]);
    final image = File('${Directory.systemTemp.path}/sv05-current-qr.png');
    final decoded = <String>[];
    var passed = false;
    await tester.pumpWidget(const MaterialApp(
        home: Scaffold(
            body: Center(child: Text('SV05: kiểm thử ảnh QR 300 thiết bị')))));
    try {
      // Let plugin tasks and file IO run independently of the fake widget clock.
      await tester.runAsync(() async {
        for (final asset in assets) {
          final dataUrl = asset['qrDataUrl'] as String;
          expect(dataUrl.startsWith('data:image/png;base64,'), true);
          await image.writeAsBytes(base64Decode(dataUrl.split(',').last));
          final capture = await scanner.analyzeImage(image.path);
          expect(capture, isNotNull, reason: asset['code']);
          final labels = capture!.barcodes
              .where(
                  (b) => b.format == BarcodeFormat.qrCode && b.rawValue != null)
              .toList();
          expect(labels.length, 1, reason: asset['code']);
          expect(labels.single.rawValue, asset['qrRawContent'],
              reason: 'Native decoder must preserve full UTF-8 payload');
          final id = AssetIdentifier.parse(labels.single.rawValue!);
          expect(id.code, asset['code']);
          expect(id.expectedId, asset['id']);
          decoded.add(id.code);
          if (decoded.length % 50 == 0) {
            // ignore: avoid_print
            print('Native QR PNG decoding: ${decoded.length}/300');
          }
        }
      });
      // runAsync forwards errors to the test binding instead of rethrowing them.
      expect(decoded.length, 300);
      expect(tester.takeException(), isNull);
      passed = true;
    } finally {
      await scanner.dispose();
      if (await image.exists()) await image.delete();
      await File('${Directory.systemTemp.path}/qr-300-native-report.json')
          .writeAsString(const JsonEncoder.withIndent('  ').convert({
        'checkedAt': DateTime.now().toUtc().toIso8601String(),
        'passed': passed,
        'platform': Platform.operatingSystem,
        'count': decoded.length,
        'codes': decoded,
        'nativeScanner': 'mobile_scanner',
        'source': 'actual backend qrDataUrl PNGs',
        'physicalCameraTested': false,
      }));
    }
  }, timeout: const Timeout(Duration(minutes: 15)));
}
