import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:dyrakdgram_mobile/stage4_tools.dart';
import 'package:dyrakdgram_mobile/stage4_sheet.dart';
import 'package:dyrakdgram_mobile/full_catalog_registry.dart';
import 'package:dyrakdgram_mobile/full_catalog_sheet.dart';
import 'package:dyrakdgram_mobile/telegram_controller.dart';
import 'package:dyrakdgram_mobile/td_transport.dart';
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
 test('full legacy catalog remains 105 IDs and stage-four has exactly eight',(){
  final catalog=jsonDecode(File('../shared/plugins/legacy_catalog.json')
    .readAsStringSync()) as Map<String,dynamic>;
  final plan=jsonDecode(File('../shared/plugins/full_catalog_execution_plan.json')
    .readAsStringSync()) as Map<String,dynamic>;
  final ids=(catalog['legacy_plugins'] as List)
    .map((x)=>(x as Map<String,dynamic>)['id']).toList();
  expect(ids.length,105);
  expect(ids.toSet().length,105);
  expect(Stage4Tools.ids.length,8);
  expect((plan['definitions'] as List).length,105);
  expect(catalog['total_source_integrated_all_platforms'],24);
  expect(catalog['total_integrated_all_platforms'],0);
  for(final id in Stage4Tools.ids){expect(ids.contains(id),isTrue);}
 });
 test('all 105 mobile registry rows match the shared execution plan',(){
  final plan=jsonDecode(File('../shared/plugins/full_catalog_execution_plan.json')
    .readAsStringSync()) as Map<String,dynamic>;
  final definitions=plan['definitions'] as List;
  expect(FullCatalogRegistry.all.length,105);
  for(var i=0;i<105;i++){
   final expected=definitions[i] as Map<String,dynamic>;
   final actual=FullCatalogRegistry.all[i];
   expect(actual.id,expected['id'],reason:actual.id);
   expect(actual.name,expected['name'],reason:actual.id);
   expect(actual.lifecycle,expected['lifecycle'],reason:actual.id);
   expect(actual.category,expected['category'],reason:actual.id);
  }
  expect(FullCatalogRegistry.filter('',kind:'source').length,24);
  expect(FullCatalogRegistry.filter('',kind:'restricted').length,6);
  expect(FullCatalogRegistry.filter('',kind:'planned').length,75);
  expect(FullCatalogRegistry.filter('legacy-105').single.name,'Habit tracker');
  expect(()=>FullCatalogRegistry.filter('a'*81),throwsFormatException);
 });
 test('stage-four permissions are opt-in, invalid IDs rejected and grants erased',(){
  final tool=Stage4Tools();
  for(final id in Stage4Tools.ids){expect(tool.enabled(id),isFalse);}
  expect(()=>tool.addHabit('walk'),throwsStateError);
  expect(()=>tool.setEnabled('legacy-001',true),throwsArgumentError);
  tool.setEnabled('legacy-044',true);tool.setDocument('test document');
  expect(tool.document,'test document');
  tool.setEnabled('legacy-044',false);
  expect(tool.document,isEmpty);
  tool.setEnabled('legacy-044',true);
  expect(()=>tool.setDocument('x'*6001),throwsFormatException);
  expect(()=>tool.setDocument('secret\u0000'),throwsFormatException);
  tool.reset();
  for(final id in Stage4Tools.ids){expect(tool.enabled(id),isFalse);}
 });
 test('integer-cents finance agrees with shared JS vectors',(){
  final values=jsonDecode(File('../shared/plugins/stage4_vectors.json')
    .readAsStringSync()) as Map<String,dynamic>;
  for(final entry in values['valid_money'] as List){
   final row=entry as List;
   final cents=Stage4Tools.moneyToCents(row[0] as String);
   expect(cents,row[1],reason:row[0] as String);
   expect(Stage4Tools.centsToText(cents),row[2]);
  }
  for(final entry in values['invalid_money'] as List){
   expect(()=>Stage4Tools.moneyToCents(entry as String),throwsFormatException);
  }
  final tool=Stage4Tools();
  tool.setEnabled('legacy-091',true);tool.setEnabled('legacy-092',true);
  tool.setBudget('100.00');
  tool.addExpense('Travel','12.34');
  final sum=tool.budgetSummary();
  expect([sum.budget,sum.spent,sum.remaining,sum.count],[10000,1234,8766,1]);
  tool.setEnabled('legacy-092',false);tool.setEnabled('legacy-092',true);
  expect(tool.expenses,isEmpty);
  expect(()=>tool.addExpense('Free','0'),throwsFormatException);
 });
 test('dictionary and deterministic multilingual learning match shared vectors',(){
  final values=jsonDecode(File('../shared/plugins/stage4_vectors.json')
    .readAsStringSync()) as Map<String,dynamic>;
  expect(Stage4Tools.words.length,12);
  for(final entry in values['dictionary'] as List){
   final row=(entry as List).cast<String>();
   expect(Stage4Tools.lookupWord(row[0]),{'en':row[0],'bg':row[1],'ru':row[2]});
   expect(Stage4Tools.lookupWord(row[1])!['en'],row[0]);
   expect(Stage4Tools.lookupWord(row[2])!['en'],row[0]);
  }
  expect(Stage4Tools.lookupWord('not in glossary'),isNull);
  expect(Stage4Tools.checkAnswer(' ЗДРАВЕЙ ','здравей'),isTrue);
  expect(Stage4Tools.wordQuiz(0,'bg')['answer'],'здравей');
  expect(Stage4Tools.jokeAt(0,'en'),Stage4Tools.jokes['en']![0]);
  expect(()=>Stage4Tools.wordQuiz(999,'bg'),throwsRangeError);
 });
 test('water reminder is time bounded and habits are ephemeral',(){
  final tool=Stage4Tools();
  tool.setEnabled('legacy-103',true);
  tool.scheduleWater(30,now:100000);
  expect(tool.waterStatus(now:100000).minutesLeft,30);
  expect(tool.waterStatus(now:100000+30*60000).due,isTrue);
  expect(()=>tool.scheduleWater(4,now:100000),throwsFormatException);
  expect(()=>tool.scheduleWater(241,now:100000),throwsFormatException);
  tool.setEnabled('legacy-105',true);
  tool.addHabit('Walk');
  final id=tool.habits.single.id;
  expect(tool.toggleHabit(id,day:'2026-12-04'),isTrue);
  expect(tool.toggleHabit(id,day:'2026-12-04'),isFalse);
  expect(()=>tool.addHabit('bad\nvalue'),throwsFormatException);
  tool.reset();expect(tool.habits,isEmpty);
  tool.setEnabled('legacy-103',true);
  expect(tool.waterStatus().scheduled,isFalse);
 });
 testWidgets('read-only full catalog renders search and 105 entries without any grants',
 (tester) async {
  await tester.pumpWidget(const MaterialApp(
    home:Scaffold(body:FullCatalogSheet())));
  await tester.pump();
  expect(find.byKey(const Key('full-catalog-search')),findsOneWidget);
  expect(find.byKey(const Key('full-catalog-count')),findsOneWidget);
  expect(find.textContaining('105 /105'),findsOneWidget);
  expect(find.byType(SwitchListTile),findsNothing);
  await tester.enterText(find.byKey(const Key('full-catalog-search')),'legacy-105');
  await tester.pump();
  expect(find.textContaining('Habit tracker'),findsOneWidget);
 });
 testWidgets('stage-four switches cannot operate without authorized normal chat',
 (tester) async {
  final td=_LocalTransport(),controller=TelegramController(td);
  await controller.start();
  await tester.pumpWidget(MaterialApp(
    home:Scaffold(body:Stage4Sheet(controller:controller,chatId:'42'))));
  await tester.pump();
  expect(find.byKey(const Key('stage4-grant-legacy-044')),findsOneWidget);
  expect(find.byKey(const Key('stage4-grant-legacy-105')),findsOneWidget);
  final switches=tester.widgetList<SwitchListTile>(
    find.byType(SwitchListTile)).toList();
  expect(switches.length,8);
  for(final field in switches){expect(field.onChanged,isNull);}
  expect(td.sent.where((x)=>x['@type']=='sendMessage'),isEmpty);
  await tester.pumpWidget(const SizedBox());
  // Run real stream cancellation outside Flutter's fake-async widget clock.
  await tester.runAsync(() async => controller.shutdown().timeout(
    const Duration(seconds: 10)));
  controller.dispose();
 });
}
