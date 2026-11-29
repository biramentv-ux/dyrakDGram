import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'package:dyrakdgram_mobile/app_i18n.dart';
import 'package:dyrakdgram_mobile/i18n_packs.dart';

void main() {
  setUp(() => AppLanguage.current.value = 'bg');
  tearDown(() => AppLanguage.current.value = 'bg');

  test('reviewed translations have exact BG/EN/RU coverage', () {
    expect(dyrakLanguagePacks.keys.toSet(), <String>{'bg', 'en', 'ru'});
    final keys = dyrakLanguagePacks['bg']!.keys.toSet();
    expect(keys.length, greaterThanOrEqualTo(190));
    for (final language in AppLanguage.supported) {
      expect(dyrakLanguagePacks[language]!.keys.toSet(), keys);
      expect(dyrakLanguagePacks[language]!.values.every((v) => v.trim().isNotEmpty), isTrue);
    }
  });

  test('translations, explicit Bulgarian fallback and unsupported locale', () async {
    expect(AppLanguage.t('Изпрати'), 'Изпрати');
    expect(await AppLanguage.choose('en'), isTrue);
    expect(AppLanguage.t('Изпрати'), 'Send');
    expect(AppLanguage.t('Неизвестен частен текст'), 'Неизвестен частен текст');
    expect(await AppLanguage.choose('xx'), isFalse);
    expect(AppLanguage.code, 'en');
    expect(await AppLanguage.choose('ru'), isTrue);
    expect(AppLanguage.t('Изпрати'), 'Отправить');
  });

  testWidgets('I18nText updates live without rebuilding the input state', (tester) async {
    await tester.pumpWidget(const MaterialApp(
      home: Scaffold(body: I18nText('Плъгини')),
    ));
    expect(find.text('Плъгини'), findsOneWidget);
    AppLanguage.current.value = 'en';
    await tester.pump();
    expect(find.text('Plugins'), findsOneWidget);
    AppLanguage.current.value = 'ru';
    await tester.pump();
    expect(find.text('Плагины'), findsOneWidget);
  });
}
