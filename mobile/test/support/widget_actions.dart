import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

/// Wait for scrolling to finish before tapping; a pending request needs bounded
/// pumps instead of pumpAndSettle (its progress indicator keeps animating).
Future<void> tapVisible(WidgetTester tester, Finder finder,
    {bool settle = true}) async {
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  if (settle) {
    await tester.pumpAndSettle();
  } else {
    await tester.pump();
  }
}

Future<Finder> operationCard(WidgetTester tester, String uuid) async {
  final marker = find.text('Mã thao tác: $uuid');
  if (marker.evaluate().isEmpty) {
    // The previous action can shrink the list while leaving it scrolled down.
    tester
        .state<ScrollableState>(find.byType(Scrollable).first)
        .position
        .jumpTo(0);
    await tester.pumpAndSettle();
  }
  if (marker.evaluate().isEmpty) {
    await tester.scrollUntilVisible(marker, 200,
        scrollable: find.byType(Scrollable).first);
  }
  await tester.ensureVisible(marker);
  await tester.pumpAndSettle();
  return find.ancestor(of: marker, matching: find.byType(Card)).first;
}
