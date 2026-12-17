// Optional renders for PR evidence; normal tests/CI need no font file or device.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

const widgetEvidenceKey = ValueKey('sv05_widget_evidence');
const _enabled = bool.fromEnvironment('SV05_WIDGET_EVIDENCE');

Future<void> prepareWidgetEvidence() async {
  if (!_enabled) return;
  const directory = String.fromEnvironment('SV05_WIDGET_EVIDENCE_FONT_DIR');
  if (directory.isEmpty) {
    throw StateError(
        'Set SV05_WIDGET_EVIDENCE_FONT_DIR to the Flutter SDK material_fonts directory.');
  }
  final text = FontLoader('Roboto');
  for (final name in [
    'roboto-regular.ttf',
    'roboto-medium.ttf',
    'roboto-bold.ttf'
  ]) {
    final bytes = await File('$directory/$name').readAsBytes();
    text.addFont(Future.value(ByteData.sublistView(bytes)));
  }
  await text.load();
  final icons =
      await File('$directory/materialicons-regular.otf').readAsBytes();
  await (FontLoader('MaterialIcons')
        ..addFont(Future.value(ByteData.sublistView(icons))))
      .load();
}

Future<void> captureWidgetEvidence(WidgetTester tester, String name) async {
  if (!_enabled) return;
  await tester.pumpAndSettle();
  final boundary =
      tester.renderObject<RenderRepaintBoundary>(find.byKey(widgetEvidenceKey));
  await tester.runAsync(() async {
    final image = await boundary.toImage(pixelRatio: 2);
    try {
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      final directory = Directory('docs/evidence/2026-12-17');
      await directory.create(recursive: true);
      await File('${directory.path}/$name.png')
          .writeAsBytes(bytes!.buffer.asUint8List());
    } finally {
      image.dispose();
    }
  });
}
