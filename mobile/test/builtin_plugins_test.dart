import 'dart:io';
import 'dart:async';
import 'dart:convert';

import 'package:dyrakdgram_mobile/builtin_plugins.dart';
import 'package:dyrakdgram_mobile/builtin_plugins_sheet.dart';
import 'package:dyrakdgram_mobile/telegram_controller.dart';
import 'package:dyrakdgram_mobile/td_transport.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

class _FakeTransport implements TdTransport {
 final stream=StreamController<TdObject>.broadcast(sync:true);
 final sent=<TdObject>[];
 @override
 Stream<TdObject> get updates=>stream.stream;
 @override
 Future<void> start() async {}
 @override
 void send(TdObject event)=>sent.add(event);
 @override
 Future<void> stop()=>stream.close();
 void emit(TdObject event)=>stream.add(event);
}
class _Keys implements DatabaseKeyStore {
 @override
 Future<String?> read(String key) async=>null;
 @override
 Future<void> write(String key,String value) async {}
}
Map<String,dynamic> _text(int id,String text,{bool outgoing=false})=> {
 'id':id,'date':100+id,'is_outgoing':outgoing,
 'content':{'@type':'messageText','text':{'@type':'formattedText','text':text}}
};

void main(){
 TestWidgetsFlutterBinding.ensureInitialized();
 test('mobile built-in grants are off by default and reset at logout',(){
  final host=BuiltinPlugins();
  expect(BuiltinPlugins.supportedIds.length,5);
  for(final id in BuiltinPlugins.supportedIds){
    expect(host.enabled(id),isFalse);
   }
  host.setEnabled('legacy-011',true);
  host.setEnabled('legacy-098',true);
  expect(host.enabled('legacy-098'),isTrue);
  host.reset();
  for(final id in BuiltinPlugins.supportedIds){
    expect(host.enabled(id),isFalse);
   }
  expect(()=>host.setEnabled('remote-untrusted',true),throwsArgumentError);
 });
 test('quick reply and emoji are inserted into a draft without sending',(){
  expect(BuiltinPlugins.quickReply(0,'bg'),'Здравей! 👋');
  expect(BuiltinPlugins.quickReply(0,'en'),'Hello! 👋');
  expect(BuiltinPlugins.quickReply(0,'ru'),'Привет! 👋');
  expect(BuiltinPlugins.selectEmoji(3),'😂');
  expect(BuiltinPlugins.composeDraft('Hello',BuiltinPlugins.selectEmoji(0)),'Hello 😀');
  expect(()=>BuiltinPlugins.composeDraft('a'*4096,'b'),throwsFormatException);
  expect(()=>BuiltinPlugins.composeDraft('','a\u0000'),throwsFormatException);
 });
 test('filter and statistics read only currently provided text messages',(){
  final data=BuiltinPlugins.loadedText([
   _text(1,'Здравей'),_text(2,'Получих',outgoing:true),
   _text(3,'Супер 😀'),{'id':4,'content':{'@type':'messagePhoto'}},
   {..._text(5,'Hidden'),'can_be_saved':false},
   {..._text(6,'Secret'),'is_secret':true},
   {..._text(7,'bad'),'is_outgoing':'true'},
  ]);
  expect(data.map((e)=>e.id).toList(),[1,2,3]);
  expect(BuiltinPlugins.loadedText([_text(1,'ok'),
    {..._text(9,'large'),'id':'9223372036854775807'}]).last.id,
    9223372036854775807);
  expect(BuiltinPlugins.filter(data,query:'Здрав').single.id,1);
  expect(BuiltinPlugins.filter(data,direction:'outgoing').single.id,2);
  expect(BuiltinPlugins.filter(data,direction:'incoming').length,2);
  final s=BuiltinPlugins.stats(data);
  expect([s.loaded,s.incoming,s.outgoing,s.withText],[3,2,1,3]);
  expect(()=>BuiltinPlugins.filter(data,direction:'secret'),throwsFormatException);
  expect(()=>BuiltinPlugins.filter(data,query:'x'*101),throwsFormatException);
 });
 test('bounded loaded snapshots cannot use extra history or long text',(){
  final loaded=BuiltinPlugins.loadedText([
   for(var i=1;i<=2000;i++)_text(i,'text'),
   _text(2500,'a'*9000)
  ]);
  expect(loaded.length,500);
  expect(loaded.first.id,1501);
  expect(BuiltinPlugins.filter(loaded).length,100);
 });
 test('calculator allows only two numbers and one operator, no eval',(){
  expect(BuiltinPlugins.calculate('12 * 3'),'36');
  expect(BuiltinPlugins.calculate('7 + -2'),'5');
  expect(BuiltinPlugins.calculate('1 / 4'),'0.25');
  expect(BuiltinPlugins.calculate('1 / 3'),'0.333333');
  expect(BuiltinPlugins.calculate('0 - 0'),'0');
  expect(()=>BuiltinPlugins.calculate('1 / 0'),throwsFormatException);
  expect(()=>BuiltinPlugins.calculate('1 + 2 + 3'),throwsFormatException);
  expect(()=>BuiltinPlugins.calculate('2**4'),throwsFormatException);
  expect(()=>BuiltinPlugins.calculate('import dart:io'),throwsFormatException);
  expect(()=>BuiltinPlugins.calculate('1234567890123 * 1'),throwsFormatException);
 });
 test('shared JS/Dart calculator vector parity',(){
  final vectors=jsonDecode(File('../shared/plugins/stage2_vectors.json').readAsStringSync())
    as Map<String,dynamic>;
  expect(vectors['schema_version'],1);
  for(final row in vectors['valid'] as List){
    final item=row as Map<String,dynamic>;
    expect(BuiltinPlugins.calculate(item['expression'] as String),
      item['result'],reason:item['expression'] as String);
  }
  for(final value in vectors['invalid'] as List){
    expect(()=>BuiltinPlugins.calculate(value),
      throwsFormatException,reason:value as String);
  }
 });
 test('catalog and native UI track all stage-one identifiers plus calculator',(){
  final raw=jsonDecode(File('../shared/plugins/legacy_catalog.json').readAsStringSync())
    as Map<String,dynamic>;
  final ids=BuiltinPlugins.supportedIds.toSet();
  final entries=(raw['legacy_plugins'] as List).cast<Map<String,dynamic>>();
  expect(entries.length,105);
  expect(entries.where((x)=>ids.contains(x['id'])).length,5);
  expect(raw['total_integrated_all_platforms'],0);
  final source=File('lib/builtin_plugins_sheet.dart').readAsStringSync();
  for(final bad in ['sendText(', 'telegram_send','getChatHistory',
    'localStorage', 'dart:io','Process.run','HttpClient(']){
   expect(source.contains(bad),isFalse,reason:bad);
  }
  expect(source.contains("Navigator.pop(context,text)"),isTrue);
 });
 test('verified account scopes plugin grants and refuses protected chats',() async {
  final td=_FakeTransport();
  final temp=await Directory.systemTemp.createTemp('dyrak-builtin-scope-');
  final app=TelegramController(td,keyStore:_Keys(),supportDirectory:()async=>temp.path);
  try{
    await app.start();
    td.emit({'@type':'updateAuthorizationState',
      'authorization_state':{'@type':'authorizationStateWaitTdlibParameters'}});
    await app.configure(apiId:'12345',
      apiHash:'0123456789abcdef0123456789abcdef',testDc:true);
    td.emit({'@type':'updateAuthorizationState',
      'authorization_state':{'@type':'authorizationStateReady'}});
    final getMe=td.sent.last;
    expect(getMe['@type'],'getMe');
    td.emit({'@type':'updateNewChat','chat':{
      '@type':'chat','id':42,'title':'Normal',
      'type':{'@type':'chatTypePrivate','user_id':77},
      'positions':[],'has_protected_content':false}});
    app.selectChat('42');
    expect(app.builtinAllowed('42'),isFalse,reason:'must verify getMe');
    td.emit({'@type':'user','@extra':'wrong-token','id':10001});
    expect(app.builtinAllowed('42'),isFalse);
    td.emit({'@type':'user','@extra':getMe['@extra'],'id':10001});
    for(var i=0;i<30 && !app.builtinAllowed('42');i++){
      await Future<void>.delayed(const Duration(milliseconds:10));
    }
    expect(app.builtinAllowed('42'),isTrue);
    app.setBuiltinEnabled('42','legacy-098',true);
    expect(app.builtins.enabled('legacy-098'),isTrue);
    expect(td.sent.where((e)=>e['@type']=='sendMessage'),isEmpty);
    td.emit({'@type':'updateNewChat','chat':{
      '@type':'chat','id':42,'title':'Protected',
      'type':{'@type':'chatTypePrivate','user_id':77},
      'positions':[],'has_protected_content':true}});
    expect(app.builtinAllowed('42'),isFalse);
    expect(()=>app.setBuiltinEnabled('42','legacy-011',true),throwsStateError);
    td.emit({'@type':'updateNewChat','chat':{
      '@type':'chat','id':42,'title':'Secret',
      'type':{'@type':'chatTypeSecret','secret_chat_id':44},
      'positions':[],'has_protected_content':false}});
    expect(app.builtinAllowed('42'),isFalse);
    app.setStreamerMask(true);
    expect(app.builtins.enabled('legacy-098'),isFalse);
    td.emit({'@type':'updateAuthorizationState',
      'authorization_state':{'@type':'authorizationStateLoggingOut'}});
    expect(app.builtinAllowed('42'),isFalse);
  } finally{
    await app.shutdown();
    app.dispose();
    await temp.delete(recursive:true);
  }
 });
 testWidgets('panel disables all grants until account and ordinary chat confirmed',
 (tester) async {
  final td=_FakeTransport();
  final app=TelegramController(td,keyStore:_Keys(),
    supportDirectory:()async=>Directory.systemTemp.path);
  await app.start();
  await tester.pumpWidget(MaterialApp(
    home:Scaffold(body:BuiltinPluginsSheet(controller:app,chatId:'42'))));
  await tester.pump();
  expect(find.byKey(const Key('builtin-grant-legacy-011')),findsOneWidget);
  expect(find.byKey(const Key('builtin-grant-legacy-098')),findsOneWidget);
  final switches=tester.widgetList<SwitchListTile>(find.byType(SwitchListTile)).toList();
  expect(switches.length,5);
  for(final tile in switches){
    expect(tile.onChanged,isNull);
   }
  expect(td.sent.where((e)=>e['@type']=='sendMessage'),isEmpty);
  await tester.pumpWidget(const SizedBox());
  // Stream cancellation uses a real async completion. Avoid fake-async deadlock.
  await tester.runAsync(() async => app.shutdown().timeout(
    const Duration(seconds: 10)));
  app.dispose();
 });
}
