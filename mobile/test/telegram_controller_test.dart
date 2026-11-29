import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'dart:io';

import 'package:dyrakdgram_mobile/main.dart';
import 'package:dyrakdgram_mobile/app_i18n.dart';
import 'package:dyrakdgram_mobile/td_transport.dart';
import 'package:dyrakdgram_mobile/telegram_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

class FakeTdTransport implements TdTransport {
  final sink = StreamController<TdObject>.broadcast(sync: true);
  final List<TdObject> sent = <TdObject>[];
  @override
  Stream<TdObject> get updates => sink.stream;
  @override
  Future<void> start() async {}
  @override
  void send(TdObject request) => sent.add(request);
  @override
  Future<void> stop() => sink.close();
  void emit(TdObject event) => sink.add(event);
}

class MemoryKeys implements DatabaseKeyStore {
  final keys = <String, String>{};
  @override
  Future<String?> read(String key) async => keys[key];
  @override
  Future<void> write(String key, String value) async {
    keys[key] = value;
  }
}

TdObject chat(String id, {String title = 'Тестов разговор'}) => {
  '@type': 'chat',
  'id': id,
  'title': title,
  'unread_count': 2,
  'positions': [
    {'list': {'@type': 'chatListMain'}, 'order': '922337203685477580'}
  ],
};

TdObject message(String id, String chatId, String text) => {
  '@type': 'message',
  'id': id,
  'chat_id': chatId,
  'is_outgoing': false,
  'content': {
    '@type': 'messageText',
    'text': {'@type': 'formattedText', 'text': text, 'entities': []},
  },
};

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late FakeTdTransport fake;
  late MemoryKeys keys;
  late Directory temp;
  late TelegramController app;

  setUp(() async {
    AppLanguage.current.value = 'bg';
    fake = FakeTdTransport();
    keys = MemoryKeys();
    temp = await Directory.systemTemp.createTemp('dyrak-mobile-test-');
    app = TelegramController(
      fake,
      keyStore: keys,
      supportDirectory: () async => temp.path,
    );
    await app.start();
  });

  tearDown(() async {
    await app.shutdown();
    app.dispose();
    await temp.delete(recursive: true);
  });

  test('two isolated database keys are generated and reused', () async {
    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateWaitTdlibParameters'}});
    await app.configure(apiId: '12345',
        apiHash: '0123456789abcdef0123456789abcdef', testDc: true);
    final test = fake.sent.last;
    expect(test['@type'], 'setTdlibParameters');
    expect(test['use_test_dc'], true);
    expect((test['database_directory'] as String).contains('tdlib-test'), true);
    expect(keys.keys.length, 1);
    expect(keys.keys.values.single.length, greaterThan(30));

    await app.configure(apiId: '12345',
        apiHash: '0123456789abcdef0123456789abcdef', testDc: true);
    expect(fake.sent.last['database_encryption_key'], test['database_encryption_key']);
    await app.configure(apiId: '12345',
        apiHash: '0123456789abcdef0123456789abcdef', testDc: false);
    expect(keys.keys.length, 2);
    expect(fake.sent.last['database_encryption_key'],
        isNot(test['database_encryption_key']));
  });

  test('only authenticated getMe identity may bind account-scoped plugins', () async {
    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateWaitTdlibParameters'}});
    await app.configure(apiId: '12345',
      apiHash: '0123456789abcdef0123456789abcdef', testDc: true);
    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateReady'}});
    final accountRequest = fake.sent.last;
    expect(accountRequest['@type'], 'getMe');
    final token = accountRequest['@extra'];
    fake.emit({'@type': 'user', '@extra': 'wrong-request', 'id': 10001});
    expect(app.templateExtensions.plugins, isEmpty);
    await expectLater(app.importTemplateExtension(), throwsStateError);
    fake.emit({'@type': 'user', '@extra': token, 'id': 10001});
    await Future<void>.delayed(const Duration(milliseconds: 20));
    final json = Uint8List.fromList(utf8.encode(jsonEncode({
      'schema_version': 1, 'id': 'account-private', 'name': 'Private',
      'version': '1.0.0',
      'templates': [{'id': 'hello', 'label': 'Hi', 'text': 'Secret draft'}],
    })));
    await app.templateExtensions.importBytes(json);
    expect(app.templateExtensions.enabledTemplates.single.text, 'Secret draft');
    expect(fake.sent.where((e) => e['@type'] == 'sendMessage'), isEmpty);

    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateClosed'}});
    expect(app.templateExtensions.plugins, isEmpty);
    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateReady'}});
    final next = fake.sent.last;
    fake.emit({'@type': 'user', '@extra': token, 'id': 10001});
    expect(app.templateExtensions.plugins, isEmpty);
    fake.emit({'@type': 'user', '@extra': next['@extra'], 'id': 20002});
    await Future<void>.delayed(const Duration(milliseconds: 20));
    expect(app.templateExtensions.plugins, isEmpty);
    expect(fake.sent.where((e) => e['@type'] == 'sendMessage'), isEmpty);
  });

  test('rejects malformed credentials without a TDLib request', () async {
    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateWaitTdlibParameters'}});
    await expectLater(
      app.configure(apiId: '0', apiHash: 'invalid', testDc: false),
      throwsFormatException,
    );
    expect(fake.sent, isEmpty);
  });

  test('authorization transitions, loaded chats and send text', () {
    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateWaitCode'}});
    app.submitAuthorization('12345');
    expect(fake.sent.last['@type'], 'checkAuthenticationCode');

    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateReady'}});
    expect(fake.sent.map((e) => e['@type']), contains('getChats'));
    fake.emit({'@type': 'updateNewChat', 'chat': chat('9007199254740990')});
    expect(app.orderedChats, hasLength(1));
    app.selectChat('9007199254740990');
    expect(fake.sent.last['@type'], 'getChatHistory');
    expect(fake.sent.last['chat_id'], 9007199254740990);

    fake.emit({'@type': 'messages',
      '@extra': 'history:9007199254740990',
      'messages': [message('300', '9007199254740990', 'Здравей')]});
    expect(app.messages['9007199254740990'], hasLength(1));
    expect(TelegramController.preview(
      app.messages['9007199254740990']!.first), 'Здравей');
    app.sendText('  тест  ');
    final request = fake.sent.last;
    expect(request['@type'], 'sendMessage');
    expect(request['chat_id'], 9007199254740990);
    expect(request['input_message_content']['text']['text'], 'тест');

    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateLoggingOut'}});
    expect(app.chats, isEmpty);
    expect(app.messages, isEmpty);
    expect(app.activeChatId, isNull);
  });

  test('mobile TDLib global search uses opaque cursors, account isolation and safe opening',() async {
    fake.emit({'@type':'updateAuthorizationState',
      'authorization_state':{'@type':'authorizationStateReady'}});
    expect(() => app.searchAllMessages('a'),throwsFormatException);
    app.searchAllMessages('важно съобщение');
    final first=fake.sent.last;
    expect(first['@type'],'searchMessages');
    expect(first['query'],'важно съобщение');
    expect(first['offset'],'');
    expect(first['limit'],40);
    expect(first['min_date'],0);
    app.loadMoreGlobalMessages();
    expect(fake.sent.last,first,reason:'no concurrent duplicate request');
    final found=message('42','700','резултат от облака');
    fake.emit({'@type':'foundMessages','@extra':first['@extra'],
      'messages':[found],'next_offset':'opaque+/page2=='});
    expect(app.globalSearchResults,hasLength(1));
    expect(app.globalSearchNextOffset,'opaque+/page2==');
    app.loadMoreGlobalMessages();
    final second=fake.sent.last;
    expect(second['offset'],'opaque+/page2==');
    fake.emit({'@type':'foundMessages','@extra':second['@extra'],
      'messages':[found,message('43','700','нова страница')],'next_offset':''});
    expect(app.globalSearchResults,hasLength(2));
    final opening=app.openGlobalSearchResult(found);
    expect(fake.sent.last['@type'],'getChat');
    final marker=fake.sent.last['@extra'];
    fake.emit({...chat('700'),'@extra':marker});
    expect(await opening,'700');
    expect(app.activeChatId,'700');
    expect(app.messages['700']!.any((m)=>m['id']=='42'),true);
    fake.emit({'@type':'updateAuthorizationState',
      'authorization_state':{'@type':'authorizationStateLoggingOut'}});
    expect(app.globalSearchResults,isEmpty);
    expect(app.globalSearchNextOffset,isEmpty);
    fake.emit({'@type':'foundMessages','@extra':first['@extra'],
      'messages':[found],'next_offset':''});
    expect(app.globalSearchResults,isEmpty);
  });

  test('mobile native Secret Chats require private contact and use local secret search',() async {
    fake.emit({'@type':'updateAuthorizationState',
      'authorization_state':{'@type':'authorizationStateReady'}});
    fake.emit({'@type':'updateNewChat','chat':chat('900')});
    expect(() => app.createSecretChatFromPrivate('900'),throwsStateError);
    fake.emit({'@type':'updateNewChat',
      'chat':{...chat('901'),'type':{'@type':'chatTypePrivate','user_id':321}}});
    final future=app.createSecretChatFromPrivate('901');
    final sent=fake.sent.last;
    expect(sent['@type'],'createNewSecretChat');
    expect(sent['user_id'],321);
    fake.emit({'@type':'chat','@extra':sent['@extra'],'id':'-98',
      'type':{'@type':'chatTypeSecret','secret_chat_id':12},
      'title':'Secret','positions':[
        {'list':{'@type':'chatListMain'},'order':'100'}]});
    expect(await future,'-98');
    app.selectChat('-98');
    app.searchChat('локално');
    final search=fake.sent.last;
    expect(search['@type'],'searchSecretMessages');
    expect(search['chat_id'],-98);
    fake.emit({'@type':'foundMessages','@extra':search['@extra'],
      'messages':[message('4','-98','локално криптирано')]});
    expect(app.searchResults,hasLength(1));
    expect(app.globalSearchResults,isEmpty);
  });

  testWidgets('mobile UI shows real chat and opens message screen',
      (tester) async {
    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateReady'}});
    fake.emit({'@type': 'updateNewChat', 'chat': chat('22')});
    await tester.pumpWidget(MaterialApp(home: MobileHome(controller: app)));
    await tester.pump();
    expect(find.text('Тестов разговор'), findsOneWidget);
    await tester.tap(find.text('Тестов разговор'));
    await tester.pumpAndSettle();
    expect(find.text('Зареди по-стари съобщения'), findsOneWidget);
    fake.emit({'@type': 'updateNewMessage',
      'message': message('23', '22', 'Получено съобщение')});
    await tester.pump();
    expect(find.text('Получено съобщение'), findsOneWidget);
  });

  test('action payloads use 64-bit numeric IDs and valid TDLib methods', () {
    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateReady'}});
    fake.emit({'@type': 'updateNewChat', 'chat': chat('42')});
    fake.emit({'@type': 'updateNewChat', 'chat': chat('43')});
    app.selectChat('42');
    app.addReaction('102', '👍');
    expect(fake.sent.last['@type'], 'addMessageReaction');
    expect(fake.sent.last['chat_id'], 42);
    expect(fake.sent.last['message_id'], 102);
    app.deleteMessage('102');
    expect(fake.sent.last['@type'], 'deleteMessages');
    expect(fake.sent.last['message_ids'], [102]);
    app.forwardMessage('102', '43');
    expect(fake.sent.last['@type'], 'forwardMessages');
    expect(fake.sent.last['chat_id'], 43);
    app.reply('102');
    app.sendText('reply', replyToMessageId: app.pendingReplyMessageId);
    expect(fake.sent.last['reply_to']['message_id'], 102);
    app.clearReply();
    expect(app.pendingReplyMessageId, isNull);
    app.editText('102', 'edited');
    expect(fake.sent.last['@type'], 'editMessageText');
    app.setTyping(true);
    expect(fake.sent.last['action']['@type'], 'chatActionTyping');
    app.setReadReceipts(false);
    expect(app.markAsRead, false);
    app.openSavedMessages();
    expect(fake.sent.last['@type'], 'getMe');
    fake.emit({'@type': 'user', '@extra': 'mobile-1', 'id': 900});
    expect(fake.sent.last['@type'], 'getMe');
    fake.emit({'@type': 'user', '@extra': 'dyrak-saved-me', 'id': 900});
    expect(fake.sent.last['@type'], 'createPrivateChat');
    expect(fake.sent.last['user_id'], 900);
    fake.emit({'@type': 'chat', '@extra': 'mobile-333',
      'id': 43, 'title': 'Other'});
    expect(app.activeChatId, '42');
    fake.emit({'@type': 'chat', '@extra': 'dyrak-saved-chat',
      'id': 43, 'title': 'Saved'});
    expect(app.activeChatId, '43');
    app.searchChat('query');
    expect(fake.sent.last['@type'], 'searchChatMessages');
    app.downloadFile(3);
    expect(fake.sent.last['@type'], 'downloadFile');
    expect(() => app.forwardMessage('102', 'not-loaded'), throwsArgumentError);
    expect(() => app.addReaction('102', '💎'), throwsArgumentError);
  });

  test('media download is triggered only for official TDLib file ids', () {
    final photo = <String, dynamic>{
      'content': {'@type': 'messagePhoto', 'photo': {
        'sizes': [{'photo': {'id': 88}}]
      }}
    };
    expect(TelegramController.fileIdForMessage(photo), 88);
    fake.emit({'@type': 'updateFile',
      'file': {'id': 88, 'local': {
        'is_downloading_completed': true,
        'path': '/sandbox/file.jpg',
      }}});
    expect(app.completedFiles[88], '/sandbox/file.jpg');
    expect(TelegramController.fileIdForMessage({'content': {}}), isNull);
  });

  test('TDLib errors and updates do not fabricate success', () {
    fake.emit({'@type': 'error', 'code': 400, 'message': 'Bad Request'});
    expect(app.error, 'Bad Request');
    fake.emit({'@type': 'updateMessageSendFailed'});
    expect(app.error, contains('не успя'));
  });

  test('inbox updates and deletes only matching message IDs', () {
    fake.emit({'@type': 'updateNewChat', 'chat': chat('1')});
    fake.emit({'@type': 'updateNewMessage',
      'message': message('10', '1', 'А')});
    fake.emit({'@type': 'updateNewMessage',
      'message': message('11', '1', 'Б')});
    fake.emit({'@type': 'updateChatReadInbox',
      'chat_id': '1', 'unread_count': 0});
    expect(app.chats['1']!['unread_count'], 0);
    fake.emit({'@type': 'updateDeleteMessages',
      'chat_id': '1', 'message_ids': ['10']});
    expect(app.messages['1']!.map((m) => m['id']).toList(), ['11']);
  });
  test('AyuGram-inspired typing opt-out never sends typing activity', () {
    fake.emit({'@type': 'updateNewChat', 'chat': chat('991')});
    app.selectChat('991');
    app.setSuppressTyping(true);
    final before = fake.sent.length;
    app.setTyping(true);
    app.setTyping(false);
    expect(fake.sent.length, before,
        reason: 'No sendChatAction is allowed with opt-out enabled');
    app.setSuppressTyping(false);
    app.setTyping(true);
    expect(fake.sent.last['@type'], 'sendChatAction');
    expect((fake.sent.last['action'] as Map)['@type'], 'chatActionTyping');
  });

  test('scheduled send requires authorized chat and valid time', () {
    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateReady'}});
    fake.emit({'@type': 'updateNewChat', 'chat': chat('108')});
    app.selectChat('108');
    final future=DateTime.now().add(const Duration(hours: 2));
    app.sendText('Test scheduled text', scheduledAt: future);
    final req=fake.sent.last;
    expect(req['@type'], 'sendMessage');
    expect(req['chat_id'], 108);
    expect(req['input_message_content']['text']['text'], 'Test scheduled text');
    final opts=req['options'] as Map<String,dynamic>;
    expect(opts['@type'], 'messageSendOptions');
    final scheduling=opts['scheduling_state'] as Map<String,dynamic>;
    expect(scheduling['@type'], 'messageSchedulingStateSendAtDate');
    expect(scheduling['repeat_period'], 0);
    expect(scheduling['send_date'], future.millisecondsSinceEpoch ~/ 1000);
    final before=fake.sent.length;
    expect(() => app.sendText('Cannot send',scheduledAt:DateTime.now()
      .subtract(const Duration(days: 1))),throwsFormatException);
    expect(fake.sent.length,before,reason:'invalid schedule must never send');
    app.sendText('Immediate text');
    expect(fake.sent.last.containsKey('options'),false);
  });

  test('schedule never bypasses authorized chat requirement', () {
    final before=fake.sent.length;
    expect(()=>app.sendText('Unauthorized',
        scheduledAt:DateTime.now().add(const Duration(hours:2))),throwsStateError);
    expect(fake.sent.length,before);
  });

  test('opt-in credential warnings do not persist or transmit data', () {
    expect(app.warnSecrets, isFalse);
    app.setWarnSecrets(true);
    expect(app.warnSecrets, isTrue);
    expect(fake.sent.where((msg)=>msg['@type']=='sendMessage'),isEmpty);
    app.setWarnSecrets(false);
    expect(app.warnSecrets,isFalse);
  });

  testWidgets('opted-in draft credential warning blocks an outgoing send',
      (tester) async {
    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateReady'}});
    fake.emit({'@type': 'updateNewChat', 'chat': chat('109')});
    app.selectChat('109');
    app.setWarnSecrets(true);
    await tester.pumpWidget(MaterialApp(
      home: ChatScreen(controller: app, chatId: '109')));
    await tester.pump();
    await tester.enterText(find.byType(TextField), 'password=examplepass123');
    await tester.tap(find.byTooltip('Изпрати'));
    await tester.pumpAndSettle();
    expect(find.text('Възможна поверителна информация'), findsOneWidget);
    expect(find.descendant(
      of: find.byType(AlertDialog),
      matching: find.textContaining('password=examplepass123'),
    ), findsNothing, reason: 'The warning must never print a matched secret');
    await tester.tap(find.text('Не изпращай'));
    await tester.pumpAndSettle();
    expect(fake.sent.where((item) => item['@type'] == 'sendMessage'), isEmpty);
  });


  test('real TDLib events power Ghost Mode and opt-in session text history', () {
    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateReady'}});
    fake.emit({'@type': 'updateNewChat', 'chat': chat('200')});
    app.selectChat('200');
    app.setGhostMode(true);
    expect(app.ghostMode, isTrue);
    final before = fake.sent.length;
    app.setTyping(true);
    app.setTyping(false);
    fake.emit({'@type': 'updateNewMessage',
      'message': message('501', '200', 'Original text')});
    expect(fake.sent.length, before,
        reason: 'Ghost Mode must not send typing or view requests');

    app.setGhostArchive(true);
    fake.emit({'@type': 'updateMessageContent', 'chat_id': 200,
      'message_id': 501,
      'new_content': {'@type': 'messageText',
        'text': {'@type': 'formattedText', 'text': 'Edited text'}}});
    expect(app.messages['200']?.single['content']['text']['text'], 'Edited text');
    expect(app.ghostJournal.entriesForChat('200').single.text, 'Original text');

    fake.emit({'@type': 'updateNewMessage',
      'message': message('503', '200', 'Cache-only text')});
    fake.emit({'@type': 'updateDeleteMessages',
      'chat_id': 200, 'message_ids': [503],
      'is_permanent': false, 'from_cache': true});
    expect(app.ghostJournal.entriesForChat('200').length, 1,
        reason: 'Only the previously edited revision, not cache eviction');
    fake.emit({'@type': 'updateDeleteMessages',
      'chat_id': 200, 'message_ids': [501], 'is_permanent': true});
    expect(app.messages['200'], isEmpty);
    expect(app.ghostJournal.entriesForChat('200').map((e) => e.text),
      ['Edited text', 'Original text']);
    app.setGhostArchive(false);
    expect(app.ghostJournal.size, 0);
    app.setGhostArchive(true);
    fake.emit({'@type': 'updateNewMessage',
      'message': message('502', '200', 'Another text')});
    fake.emit({'@type': 'updateDeleteMessages',
      'chat_id': 200, 'message_ids': [502], 'is_permanent': true});
    expect(app.ghostJournal.size, 1);
    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateClosed'}});
    expect(app.ghostJournal.size, 0);
    expect(app.ghostJournal.enabled, isFalse);
  });

  test('presence uses only the official online option and Premium story request', () {
    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateReady'}});
    app.setOnlinePresence(false);
    app.setOnlinePresence(true);
    app.activateStoryStealth();
    final options=fake.sent.where((v)=>v['@type']=='setOption').toList();
    expect(options.length, 2);
    expect(options.first['name'], 'online');
    expect(options.first['value']['@type'], 'optionValueBoolean');
    expect(options.first['value']['value'], false);
    expect(options.last['value']['value'], true);
    expect(fake.sent.where((v)=>v['@type']=='activateStoryStealthMode').length, 1);
    expect(fake.sent.where((v)=>v['@type']=='viewStory').length, 0);
  });

  test('encrypted archive is unavailable before authenticated getMe identity', () async {
    await expectLater(app.unlockEncryptedArchive('a secure passphrase'),
        throwsA(isA<StateError>()));
    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateReady'}});
    await expectLater(app.unlockEncryptedArchive('a secure passphrase'),
        throwsA(isA<StateError>()));
    fake.emit({'@type': 'user', '@extra': 'dyrak-plugin-account-1',
      'id': 12345, 'is_premium': false});
    expect(app.ghostAccountId, '12345');
    await app.unlockEncryptedArchive('a secure passphrase');
    expect(app.encryptedVault.unlocked, true);
    app.lockEncryptedArchive();
    expect(app.encryptedVault.unlocked, false);
  });


  test('official Telegram SMS and Telegram code delivery only resends when allowed', () {
    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateWaitPhoneNumber'}});
    expect(() => app.submitAuthorization('0888123456'), throwsFormatException);
    expect(fake.sent, isEmpty);
    app.submitAuthorization('+359888123456');
    expect(fake.sent.last['@type'], 'setAuthenticationPhoneNumber');
    expect(fake.sent.last['phone_number'], '+359888123456');

    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {
        '@type': 'authorizationStateWaitCode',
        'code_info': {
          'type': {'@type': 'authenticationCodeTypeTelegramMessage'},
          'next_type': {'@type': 'authenticationCodeTypeSms'},
          'timeout': 45,
        },
      },
    });
    expect(app.codeDeliveryChannel, 'Telegram');
    expect(app.nextCodeDeliveryChannel, 'SMS');
    expect(app.canResendAuthenticationCode, isFalse);
    expect(app.codeResendSeconds, greaterThan(0));
    expect(() => app.resendAuthenticationCode(), throwsStateError);

    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {
        '@type': 'authorizationStateWaitCode',
        'code_info': {
          'type': {'@type': 'authenticationCodeTypeSms', 'length': 5},
          'next_type': {'@type': 'authenticationCodeTypeSms'},
          'timeout': 0,
        },
      },
    });
    expect(app.codeDeliveryChannel, 'SMS');
    expect(app.codeIsNumeric, isTrue);
    expect(app.canResendAuthenticationCode, isTrue);
    app.resendAuthenticationCode();
    expect(fake.sent.last['@type'], 'resendAuthenticationCode');
    expect(fake.sent.last['reason'], isNull);
    expect(app.canResendAuthenticationCode, isFalse);
    expect(() => app.resendAuthenticationCode(), throwsStateError);
    app.submitAuthorization('12345');
    expect(fake.sent.last['@type'], 'checkAuthenticationCode');
    expect(fake.sent.last['code'], '12345');
    expect(() => app.submitAuthorization(List<String>.filled(65, 'x').join()), throwsFormatException);

    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {
        '@type': 'authorizationStateWaitCode',
        'code_info': {
          'type': {'@type': 'authenticationCodeTypeSms'},
          'next_type': null, 'timeout': 0,
        },
      },
    });
    expect(app.canResendAuthenticationCode, isFalse);
    expect(() => app.resendAuthenticationCode(), throwsStateError);
    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateReady'}});
    expect(app.codeDeliveryChannel, isNull);
    expect(app.nextCodeDeliveryChannel, isNull);
    expect(app.canResendAuthenticationCode, isFalse);
  });

  testWidgets('mobile login displays actual SMS delivery and official resend', (tester) async {
    await tester.pumpWidget(MaterialApp(home: MobileHome(controller: app)));
    fake.emit({'@type': 'updateAuthorizationState',
      'authorization_state': {'@type': 'authorizationStateWaitCode',
        'code_info': {
          'type': {'@type': 'authenticationCodeTypeSms'},
          'next_type': {'@type': 'authenticationCodeTypeSms'},
          'timeout': 0,
        },
      },
    });
    await tester.pump();
    expect(find.textContaining('SMS'), findsWidgets);
    expect(find.text('Изпрати код отново'), findsOneWidget);
    await tester.tap(find.text('Изпрати код отново'));
    await tester.pump();
    expect(fake.sent.last['@type'], 'resendAuthenticationCode');
    expect(app.canResendAuthenticationCode, isFalse);
    await tester.pumpWidget(const MaterialApp(home: SizedBox()));
  });

}
