import 'dart:convert';
import 'dart:io';
import 'dart:async';
import 'package:dyrakdgram_mobile/ten_pack.dart';
import 'package:dyrakdgram_mobile/ten_pack_sheet.dart';
import 'package:dyrakdgram_mobile/td_transport.dart';
import 'package:dyrakdgram_mobile/telegram_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

class _LocalTransport implements TdTransport {
 final events=StreamController<TdObject>.broadcast(sync:true);
 final sent=<TdObject>[];
 @override
 Stream<TdObject> get updates=>events.stream;
 @override
 Future<void> start() async {}
 @override
 void send(TdObject value){sent.add(value);}
 @override
 Future<void> stop()=>events.close();
}

void main(){
 TestWidgetsFlutterBinding.ensureInitialized();
 test('ten-pack contains ten distinct IDs and is disabled by default',(){
  expect(TenPackStore.ids.length,10);
  expect(TenPackStore.ids.toSet().length,10);
  final s=TenPackStore();
  for(final id in TenPackStore.ids){expect(s.enabled(id),isFalse);}
  expect(()=>s.addNote('private'),throwsStateError);
  expect(()=>s.setEnabled('legacy-001',true),throwsArgumentError);
 });
 test('theme colors and reduced animation remain session-only',(){
  final s=TenPackStore();
  s.setEnabled('legacy-017',true);
  s.setEnabled('legacy-018',true);
  s.setEnabled('legacy-020',true);
  s.setTheme('light');s.setAccent('green');s.setEconomy(true);
  expect([s.theme,s.accent,s.economy],['light','green',true]);
  s.setEnabled('legacy-017',false);
  expect(s.theme,'dark');
  s.reset();
  expect([s.theme,s.accent,s.economy],['dark','blue',false]);
  for(final id in TenPackStore.ids){expect(s.enabled(id),isFalse);}
 });
 test('tasks, notes, cards work without persistence, auto-send or input markup',(){
  final s=TenPackStore();
  for(final id in ['legacy-042','legacy-043','legacy-097']){
   s.setEnabled(id,true);
  }
  s.addTask('Проверка');
  expect(s.tasks.single.done,isFalse);
  s.toggleTask(s.tasks.single.id);
  expect(s.tasks.single.done,isTrue);
  s.addNote('<script>plain text</script>');
  expect(s.notes.single.text,'<script>plain text</script>');
  s.addCard('Въпрос','Отговор');
  expect(s.cards.single.extra,'Отговор');
  expect(()=>s.addNote('A'*301),throwsFormatException);
  expect(()=>s.addTask('A\nB'),throwsFormatException);
  final taskId=s.tasks.single.id;
  s.remove('tasks',taskId);
  expect(s.tasks,isEmpty);
  s.setEnabled('legacy-043',false);
  s.setEnabled('legacy-043',true);
  expect(s.notes,isEmpty);
  s.reset();expect(s.cards,isEmpty);
 });
 test('units match the exact shared browser fixture vectors',(){
  final fixtures=jsonDecode(File('../shared/plugins/stage3_units_vectors.json')
    .readAsStringSync()) as Map<String,dynamic>;
  expect(fixtures['schema_version'],1);
  for(final row in fixtures['valid'] as List){
   final values=(row as List).cast<String>();
   expect(TenPackStore.convert(values[0],values[1]),values[2],reason:values.join('/'));
  }
  for(final row in fixtures['invalid'] as List){
   final values=(row as List).cast<String>();
   expect(()=>TenPackStore.convert(values[0],values[1]),throwsFormatException);
  }
 });
 test('105 catalog names remain real but ten-pack is a selected subset',(){
  final source=jsonDecode(File('../shared/plugins/legacy_catalog.json')
    .readAsStringSync()) as Map<String,dynamic>;
  final ids=(source['legacy_plugins'] as List)
    .map((p)=>(p as Map<String,dynamic>)['id']).toSet();
  for(final id in TenPackStore.ids){expect(ids.contains(id),isTrue);}
  final pack=jsonDecode(File('../shared/plugins/ten_pack_v1.json')
    .readAsStringSync()) as Map<String,dynamic>;
  expect(pack['plugin_count'],10);
  expect(pack['autoload'],isFalse);
  expect(pack['default_enabled'],isFalse);
  final selected=(pack['entries'] as List)
    .map((x)=>(x as Map<String,dynamic>)['id']).toList();
  expect(selected,TenPackStore.ids);
  expect(ids.length,105);
  expect(source['total_integrated_all_platforms'],0);
 });
 testWidgets('ten-pack grants cannot run without confirmed Telegram account',
 (tester) async {
  final td=_LocalTransport(),app=TelegramController(td);
  await app.start();
  await tester.pumpWidget(MaterialApp(
    home:Scaffold(body:TenPackSheet(controller:app,chatId:'42'))));
  await tester.pump();
  expect(find.byKey(const Key('ten-pack-grant-legacy-017')),findsOneWidget);
  expect(find.byKey(const Key('ten-pack-grant-legacy-019')),findsOneWidget);
  for(final sw in tester.widgetList<SwitchListTile>(find.byType(SwitchListTile))){
   expect(sw.onChanged,isNull);
  }
  expect(td.sent.where((x)=>x['@type']=='sendMessage'),isEmpty);
  await tester.pumpWidget(const SizedBox());
  // Stream cancellation uses a real async completion. Avoid fake-async deadlock.
  await tester.runAsync(() async => app.shutdown().timeout(
    const Duration(seconds: 10)));
  app.dispose();
 });
}
