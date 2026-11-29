import 'dart:convert';
import 'dart:io';
import 'package:dyrakdgram_mobile/stars_payment_security_lab.dart';
import 'package:dyrakdgram_mobile/app_i18n.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  setUp(() => AppLanguage.current.value = 'bg');
  test('local Stars lab cannot expose real Telegram access', () {
    final lab = StarsPaymentSecurityLab();
    expect(lab.offlineOnly, isTrue);
    expect(StarsPaymentSecurityLab.id, 'stars-payment-security-lab');
    expect(lab.simulatedDeliveries, 0);
    expect(() => lab.dispatch('payments.sendStarsForm'), throwsArgumentError);
    expect(lab.simulatedContentUnlocked, isFalse);
  });

  test('shared desktop/android/ios test scenarios have identical results', () {
    final raw = File('../shared/plugins/stars_lab_vectors.json')
        .readAsStringSync();
    final vectors = jsonDecode(raw) as Map<String, dynamic>;
    expect(vectors['schema_version'], 1);
    expect(vectors['lab_id'], StarsPaymentSecurityLab.id);
    for (final example in vectors['cases'] as List) {
      final item = example as Map<String, dynamic>;
      final lab = StarsPaymentSecurityLab();
      for (final event in item['events'] as List) {
        lab.dispatch(event as String);
      }
      expect(lab.simulatedContentUnlocked, item['unlocked'],
          reason: item['id'] as String);
      expect(lab.simulatedDeliveries, item['deliveries'],
          reason: item['id'] as String);
    }
  });

  test('reset removes all simulated payment state and audit entries', () {
    final lab = StarsPaymentSecurityLab();
    lab.dispatch('checkout');
    lab.dispatch('receipt');
    expect(lab.simulatedDeliveries, 1);
    lab.reset();
    expect(lab.simulatedContentUnlocked, isFalse);
    expect(lab.simulatedDeliveries, 0);
    expect(lab.log, isEmpty);
  });

  testWidgets('dialog is usable and its fake client result cannot unlock goods',
      (tester) async {
    await tester.pumpWidget(const MaterialApp(
      home: Scaffold(body: StarsPaymentLabDialog()),
    ));
    expect(find.textContaining('САМО ЛОКАЛНА СИМУЛАЦИЯ'), findsOneWidget);
    expect(find.byKey(const Key('stars-lab-status')), findsOneWidget);
    await tester.tap(find.text('1. pre_checkout_query'));
    await tester.pump();
    await tester.tap(find.text('2. Локален резултат'));
    await tester.pump();
    expect(find.textContaining('съдържанието остава заключено'), findsOneWidget);
  });
}
