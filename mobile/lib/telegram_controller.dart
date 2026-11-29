import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:path_provider/path_provider.dart';

import 'td_transport.dart';
import 'template_extensions.dart';
import 'foreign_plugin_quarantine.dart';
import 'message_schedule.dart';
import 'ghost_journal.dart';
import 'encrypted_ghost_vault.dart';
import 'signed_wasm_plugins.dart';

abstract class DatabaseKeyStore {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
}

class DeviceKeyStore implements DatabaseKeyStore {
  const DeviceKeyStore();
  static const _storage = FlutterSecureStorage(
    iOptions: IOSOptions(
      accessibility: KeychainAccessibility.first_unlock_this_device,
      synchronizable: false,
    ),
    aOptions: AndroidOptions(),
  );

  @override
  Future<String?> read(String key) => _storage.read(key: key);

  @override
  Future<void> write(String key, String value) =>
      _storage.write(key: key, value: value);
}

/// UI state comes exclusively from real TDLib events. No simulated messages.
class TelegramController extends ChangeNotifier {
  TelegramController(
    this.transport, {
    DatabaseKeyStore? keyStore,
    Future<String> Function()? supportDirectory,
  })  : _keyStore = keyStore ?? const DeviceKeyStore(),
        _supportDirectory = supportDirectory ?? _defaultSupportDirectory {
    ghostJournal.onCapture = (entry) {
      if (!encryptedVault.unlocked) return;
      unawaited(encryptedVault.append(entry).then((_) {
        notifyListeners();
      }).catchError((Object _) {
        error = 'Криптираният архив не можа да бъде записан.';
        notifyListeners();
      }));
    };
  }

  final TdTransport transport;
  final TemplateExtensions templateExtensions = TemplateExtensions();
  final ForeignQuarantine foreignQuarantine = ForeignQuarantine();
  final SignedWasmPlugins signedWasm = SignedWasmPlugins(
      platform: Platform.isAndroid ? 'android' : Platform.isIOS ? 'ios' : 'unsupported');
  bool get signedWasmReady => authorizationState == 'authorizationStateReady' &&
      _pluginAccount != null;
  String? _pluginRoot;
  String? _pluginEnvironment;
  String? _pluginAccount;
  int _pluginAuthorizationEpoch = 0;

  final DatabaseKeyStore _keyStore;
  final Future<String> Function() _supportDirectory;
  StreamSubscription<TdObject>? _subscription;
  String authorizationState = 'starting';
  // TDLib selects code delivery and optional next channel. SMS is never forced.
  static const codeChannels = <String, String>{
    'authenticationCodeTypeTelegramMessage': 'Telegram',
    'authenticationCodeTypeSms': 'SMS',
    'authenticationCodeTypeSmsWord': 'SMS',
    'authenticationCodeTypeSmsPhrase': 'SMS',
    'authenticationCodeTypeFirebaseAndroid': 'SMS',
    'authenticationCodeTypeFirebaseIos': 'SMS',
    'authenticationCodeTypeCall': 'телефонно обаждане',
    'authenticationCodeTypeFlashCall': 'телефонно обаждане',
    'authenticationCodeTypeMissedCall': 'пропуснато обаждане',
    'authenticationCodeTypeFragment': 'Fragment',
  };
  String? codeDeliveryChannel;
  String? nextCodeDeliveryChannel;
  bool codeIsNumeric = false;
  DateTime? _codeResendAfter;
  bool _codeResendPending = false;
  Timer? _codeResendTimer;
  int get codeResendSeconds {
    final deadline = _codeResendAfter;
    if (deadline == null) return 0;
    final ms = deadline.difference(DateTime.now()).inMilliseconds;
    return ms <= 0 ? 0 : (ms + 999) ~/ 1000;
  }
  bool get canResendAuthenticationCode =>
      authorizationState == 'authorizationStateWaitCode' &&
      nextCodeDeliveryChannel != null && codeResendSeconds == 0 &&
      !_codeResendPending;
  void resendAuthenticationCode() {
    if (!canResendAuthenticationCode) {
      throw StateError('Telegram code resend is not yet permitted');
    }
    _codeResendPending = true;
    // TDLib enforces the server-selected next method and rate limits.
    send('resendAuthenticationCode', {'reason': null});
    notifyListeners();
  }
  void _updateAuthCodeDelivery(dynamic state, String next) {
    _codeResendTimer?.cancel();
    _codeResendTimer = null;
    codeDeliveryChannel = null;
    nextCodeDeliveryChannel = null;
    codeIsNumeric = false;
    _codeResendAfter = null;
    _codeResendPending = false;
    if (next != 'authorizationStateWaitCode' || state is! Map) return;
    final info = state['code_info'];
    if (info is! Map) return;
    final type = info['type'];
    final nextType = info['next_type'];
    final kind = type is Map ? type['@type']?.toString() : null;
    final fallbackKind = nextType is Map ? nextType['@type']?.toString() : null;
    codeDeliveryChannel = codeChannels[kind];
    nextCodeDeliveryChannel = codeChannels[fallbackKind];
    codeIsNumeric = const <String>{
      'authenticationCodeTypeSms', 'authenticationCodeTypeTelegramMessage',
      'authenticationCodeTypeCall', 'authenticationCodeTypeMissedCall',
    }.contains(kind);
    final timeout = info['timeout'];
    final seconds = timeout is int && timeout >= 0 ? min(timeout, 3600) : 0;
    _codeResendAfter = DateTime.now().add(Duration(seconds: seconds));
    if (nextCodeDeliveryChannel != null && seconds > 0) {
      _codeResendTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
        if (authorizationState != 'authorizationStateWaitCode' ||
            codeResendSeconds == 0) timer.cancel();
        notifyListeners();
      });
    }
  }
  String? error;
  String? activeChatId;
  final Map<String, TdObject> chats = <String, TdObject>{};
  final Map<String, List<TdObject>> messages = <String, List<TdObject>>{};
  int _sequence = 0;
  bool markAsRead = true;
  // Session-only preferences. No false server-side Ghost Mode guarantees.
  bool streamerMask = false;
  bool unreadOnly = false;
  bool confirmBeforeSend = false;
  bool suppressTyping = false;
  final GhostJournal ghostJournal = GhostJournal();
  final EncryptedGhostVault encryptedVault = EncryptedGhostVault();
  bool _sessionGhostArchive = false;
  String? ghostAccountId;
  bool get sessionGhostArchive => _sessionGhostArchive;
  void _syncGhostArchive() =>
      ghostJournal.setEnabled(_sessionGhostArchive || encryptedVault.unlocked);
  Future<void> unlockEncryptedArchive(String passphrase) async {
    final account = ghostAccountId;
    if (account == null || authorizationState != 'authorizationStateReady') {
      throw StateError('Telegram account is not ready');
    }
    final base = await _supportDirectory();
    if (Platform.isIOS) {
      final root = Directory('$base${Platform.pathSeparator}ghost-vaults');
      await root.create(recursive: true);
      const channel = MethodChannel('dyrakdgram/security');
      await channel.invokeMethod<void>('excludeFromBackup', root.path);
    }
    await encryptedVault.unlock(
      accountId: account, passphrase: passphrase, directory: base);
    _syncGhostArchive();
    notifyListeners();
  }
  void lockEncryptedArchive() {
    encryptedVault.lock();
    _syncGhostArchive();
    notifyListeners();
  }
  Future<void> clearEncryptedArchive() async {
    await encryptedVault.clear();
    notifyListeners();
  }
  void activateStoryStealth() {
    if (authorizationState != 'authorizationStateReady') return;
    send('activateStoryStealthMode');
  }
  void setOnlinePresence(bool online) {
    if (authorizationState != 'authorizationStateReady') return;
    send('setOption', {
      'name': 'online',
      'value': {'@type': 'optionValueBoolean', 'value': online},
    });
  }
  bool get ghostMode => !markAsRead && suppressTyping;
  void setGhostMode(bool enabled) {
    // Only explicit outbound read and typing requests from THIS client.
    markAsRead = !enabled;
    suppressTyping = enabled;
    notifyListeners();
  }
  void setGhostArchive(bool enabled) {
    _sessionGhostArchive = enabled;
    _syncGhostArchive();
    notifyListeners();
  }
  void clearGhostArchive() {
    ghostJournal.clear();
    notifyListeners();
  }
  bool warnSecrets = false; // local draft analysis, explicitly opt-in
  void setWarnSecrets(bool enabled) {
    warnSecrets = enabled;
    notifyListeners();
  }

  void setSuppressTyping(bool value) {
    suppressTyping = value;
    notifyListeners();
  }
  void setStreamerMask(bool value) {
    streamerMask = value;
    if (value) clearGlobalSearch();
    notifyListeners();
  }
  void setUnreadOnly(bool value) {
    unreadOnly = value;
    notifyListeners();
  }
  void setConfirmBeforeSend(bool value) {
    confirmBeforeSend = value;
    notifyListeners();
  }
  String connectionState = 'connectionStateWaitingForNetwork';
  final Map<String, bool> typing = <String, bool>{};
  final Map<String, TdObject> searchResults = <String, TdObject>{};
  // The official TDLib global search excludes Secret Chats.
  final List<TdObject> globalSearchResults = <TdObject>[];
  final Set<String> _globalResultIds = <String>{};
  String globalSearchQuery = '';
  String globalSearchNextOffset = '';
  bool globalSearchLoading = false;
  int _globalSearchEpoch = 0;
  Completer<String>? _pendingGlobalOpen;
  String? _pendingGlobalChatId;
  TdObject? _pendingGlobalMessage;
  Completer<String>? _pendingSecretCreate;
  String? _pendingSecretExtra;
  int _secretSearchEpoch=0;
  final Map<int, String> completedFiles = <int, String>{};
  String? pendingReplyMessageId;

  static int numericId(String id) {
    final value = int.tryParse(id);
    if (value == null) throw const FormatException('Invalid Telegram integer ID');
    return value;
  }

  void setReadReceipts(bool enabled) {
    markAsRead = enabled;
    notifyListeners();
  }

  void _markRead(String id) {
    if (!markAsRead) return;
    final ids = (messages[id] ?? [])
        .where((m) => m['is_outgoing'] != true)
        .map((m) => int.tryParse(m['id'].toString()))
        .whereType<int>()
        .take(100)
        .toList();
    if (ids.isNotEmpty) {
      send('viewMessages', {
        'chat_id': numericId(id),
        'message_ids': ids,
        'source': {'@type': 'messageSourceChatHistory'},
        'force_read': true,
      });
    }
  }

  static Future<String> _defaultSupportDirectory() async =>
      (await getApplicationSupportDirectory()).path;

  Future<void> start() async {
    _subscription ??= transport.updates.listen(handleEvent);
    try {
      await transport.start();
    } catch (_) {
      error = 'Нативната TDLib библиотека липсва или не може да се зареди.';
      authorizationState = 'nativeUnavailable';
      notifyListeners();
    }
  }

  Future<void> configure({
    required String apiId,
    required String apiHash,
    required bool testDc,
  }) async {
    if (authorizationState != 'authorizationStateWaitTdlibParameters') {
      throw StateError('TDLib is not waiting for configuration');
    }
    final id = int.tryParse(apiId.trim());
    if (id == null || id <= 0 ||
        !RegExp(r'^[0-9a-fA-F]{32}$').hasMatch(apiHash.trim())) {
      throw const FormatException('Невалиден Telegram API ID или API hash.');
    }
    final environment = testDc ? 'test' : 'production';
    final keyName = 'tdlib-database-key-$environment';
    var dbKey = await _keyStore.read(keyName);
    if (dbKey == null) {
      final random = Random.secure();
      dbKey = base64Encode(List<int>.generate(32, (_) => random.nextInt(256)));
      await _keyStore.write(keyName, dbKey);
    }
    final base = await _supportDirectory();
    final database = Directory(
        '$base${Platform.pathSeparator}tdlib-$environment');
    final downloads = Directory(
        '$base${Platform.pathSeparator}files-$environment');
    await database.create(recursive: true);
    await downloads.create(recursive: true);
    // Account identity is not known before getMe succeeds.
    // Never share templates across different users in the same test/prod DC.
    templateExtensions.clear();
    foreignQuarantine.clear();
    signedWasm.reset();
    _pluginAccount = null;
    _pluginRoot = base;
    _pluginEnvironment = environment;
    if (Platform.isIOS) {
      // Refuse initialization if TDLib data could be included in iCloud backup.
      const security = MethodChannel('dyrakdgram/security');
      await security.invokeMethod<void>('excludeFromBackup', database.path);
      await security.invokeMethod<void>('excludeFromBackup', downloads.path);
    }
    send('setTdlibParameters', <String, dynamic>{
      'use_test_dc': testDc,
      'database_directory': database.path,
      'files_directory': downloads.path,
      'database_encryption_key': dbKey,
      'use_file_database': true,
      'use_chat_info_database': true,
      'use_message_database': true,
      'use_secret_chats': true,
      'api_id': id,
      'api_hash': apiHash.trim(),
      'system_language_code': 'bg',
      'device_model': Platform.isIOS ? 'iOS' : 'Android',
      'system_version': Platform.operatingSystemVersion,
      'application_version': '0.1.0',
    });
  }

  void send(String method, [Map<String, dynamic> args = const {}]) {
    transport.send(<String, dynamic>{
      '@type': method,
      ...args,
      '@extra': 'mobile-${++_sequence}',
    });
  }

  void submitAuthorization(String value, {String lastName = ''}) {
    final field = value.trim();
    if (field.isEmpty) throw const FormatException('Въведи стойност.');
    if (authorizationState == 'authorizationStateWaitPhoneNumber' &&
        !RegExp(r'^\+[1-9][0-9]{5,14}
      case 'authorizationStateWaitPhoneNumber':
        send('setAuthenticationPhoneNumber', {'phone_number': field});
      case 'authorizationStateWaitCode':
        send('checkAuthenticationCode', {'code': field});
      case 'authorizationStateWaitPassword':
        send('checkAuthenticationPassword', {'password': value});
      case 'authorizationStateWaitEmailAddress':
        send('setAuthenticationEmailAddress', {'email_address': field});
      case 'authorizationStateWaitEmailCode':
        send('checkAuthenticationEmailCode', {
          'code': {'@type': 'emailAddressAuthenticationCode', 'code': field}
        });
      case 'authorizationStateWaitRegistration':
        send('registerUser', {'first_name': field, 'last_name': lastName.trim()});
      default:
        throw StateError('Not an authorization input state');
    }
  }

  void loadChats() {
    if (authorizationState != 'authorizationStateReady') return;
    send('loadChats', {
      'chat_list': {'@type': 'chatListMain'},
      'limit': 50,
    });
    send('getChats', {
      'chat_list': {'@type': 'chatListMain'},
      'limit': 50,
    });
  }

  void selectChat(String id) {
    if (!chats.containsKey(id)) throw ArgumentError('Unknown chat');
    signedWasm.cancelActive('Chat changed');
    _secretSearchEpoch++;
    searchResults.clear();
    activeChatId = id;
    messages.putIfAbsent(id, () => <TdObject>[]);
    _requestHistory(id, 0);
    _markRead(id);
    notifyListeners();
  }

  void _requestHistory(String id, int fromId) {
    transport.send(<String, dynamic>{
      '@type': 'getChatHistory',
      'chat_id': numericId(id),
      'from_message_id': fromId,
      'offset': fromId == 0 ? 0 : 1,
      'limit': 40,
      'only_local': false,
      '@extra': 'history:$id',
    });
  }

  void loadOlder() {
    final id = activeChatId;
    if (id == null) return;
    final items = messages[id] ?? [];
    if (items.isEmpty) return;
    final oldest = items
        .map((item) => int.tryParse(item['id'].toString()) ?? 0)
        .where((v) => v > 0)
        .fold<int>(0, (previous, value) =>
            previous == 0 || value < previous ? value : previous);
    if (oldest > 0) _requestHistory(id, oldest);
  }

  void sendText(String text, {String? replyToMessageId, DateTime? scheduledAt}) {
    if (authorizationState != 'authorizationStateReady' ||
        activeChatId == null) {
      throw StateError('No active authorized chat');
    }
    final trimmed = text.trim();
    if (trimmed.isEmpty || trimmed.runes.length > 4096) {
      throw const FormatException('Съобщението трябва да е от 1 до 4096 знака.');
    }
    // Validate before touching TDLib, and never silently fall back to an
    // immediate send if scheduling is invalid or unsupported by the server.
    final scheduleOptions = scheduledAt == null
        ? null : MessageSchedule.options(scheduledAt);
    send('sendMessage', {
      'chat_id': numericId(activeChatId!),
      if (scheduleOptions != null) 'options': scheduleOptions,
      if (replyToMessageId != null)
        'reply_to': {
          '@type': 'inputMessageReplyToMessage',
          'message_id': numericId(replyToMessageId),
        },
      'input_message_content': {
        '@type': 'inputMessageText',
        'text': {'@type': 'formattedText', 'text': trimmed, 'entities': []},
      },
    });
  }

  void reply(String messageId) {
    if (activeChatId == null) throw StateError('No selected chat');
    pendingReplyMessageId = messageId;
    notifyListeners();
  }

  void clearReply() {
    pendingReplyMessageId = null;
    notifyListeners();
  }

  void editText(String messageId, String newText) {
    final chat = activeChatId;
    final text = newText.trim();
    if (chat == null || text.isEmpty || text.runes.length > 4096) {
      throw const FormatException('Invalid message edit');
    }
    send('editMessageText', {
      'chat_id': numericId(chat),
      'message_id': numericId(messageId),
      'input_message_content': {
        '@type': 'inputMessageText',
        'text': {'@type': 'formattedText', 'text': text, 'entities': []},
      },
    });
  }

  void deleteMessage(String messageId, {bool revoke = true}) {
    final chat = activeChatId;
    if (chat == null) throw StateError('No selected chat');
    send('deleteMessages', {
      'chat_id': numericId(chat),
      'message_ids': [numericId(messageId)],
      'revoke': revoke,
    });
  }

  void addReaction(String messageId, String emoji) {
    final chat = activeChatId;
    if (chat == null || emoji.isEmpty) throw ArgumentError('Invalid reaction');
    const allowed = ['👍', '❤️', '🔥', '😂', '😮', '😢', '👏', '🎉'];
    if (!allowed.contains(emoji)) throw ArgumentError('Unsupported emoji reaction');
    send('addMessageReaction', {
      'chat_id': numericId(chat),
      'message_id': numericId(messageId),
      'reaction_type': {'@type': 'reactionTypeEmoji', 'emoji': emoji},
      'is_big': false,
      'update_recent_reactions': false,
    });
  }

  void forwardMessage(String messageId, String destinationChatId) {
    final chat = activeChatId;
    if (chat == null || !chats.containsKey(destinationChatId)) {
      throw ArgumentError('Forward destination must be a loaded chat');
    }
    send('forwardMessages', {
      'chat_id': numericId(destinationChatId),
      'from_chat_id': numericId(chat),
      'message_ids': [numericId(messageId)],
      'send_copy': false,
      'remove_caption': false,
    });
  }

  void setTyping(bool value) {
    if (suppressTyping) return;
    final chat = activeChatId;
    if (chat == null) return;
    send('sendChatAction', {
      'chat_id': numericId(chat),
      'action': {'@type': value ? 'chatActionTyping' : 'chatActionCancel'},
    });
  }

  void openSavedMessages() => transport.send({
        '@type': 'getMe',
        '@extra': 'dyrak-saved-me',
      });

  void clearGlobalSearch() {
    _globalSearchEpoch++;
    globalSearchQuery = '';
    globalSearchNextOffset = '';
    globalSearchLoading = false;
    globalSearchResults.clear();
    _globalResultIds.clear();
    if (_pendingGlobalOpen != null) {
      _pendingGlobalOpen!.completeError(StateError('Global search cancelled'));
    }
    _pendingGlobalOpen = null;
    _pendingGlobalChatId = null;
    _pendingGlobalMessage = null;
    notifyListeners();
  }

  void searchAllMessages(String query) {
    final trimmed = query.trim();
    if (authorizationState != 'authorizationStateReady' || streamerMask ||
        trimmed.runes.length < 2 || trimmed.runes.length > 200 ||
        RegExp(r'[\x00-\x1f\x7f]').hasMatch(trimmed)) {
      throw const FormatException('Въведи между 2 и 200 символа.');
    }
    clearGlobalSearch();
    globalSearchQuery=trimmed;
    loadMoreGlobalMessages(first:true);
  }

  void loadMoreGlobalMessages({bool first=false}) {
    if (authorizationState != 'authorizationStateReady' || streamerMask ||
        globalSearchQuery.isEmpty || globalSearchLoading ||
        (!first && globalSearchNextOffset.isEmpty)) {
      return;
    }
    final offset=first ? '' : globalSearchNextOffset;
    globalSearchLoading=true;
    transport.send({
      '@type':'searchMessages','query':globalSearchQuery,
      'offset':offset,'limit':40,'min_date':0,'max_date':0,
      '@extra':'mobile-global-search:$_globalSearchEpoch',
    });
    notifyListeners();
  }

  Future<String> openGlobalSearchResult(TdObject message) async {
    if (authorizationState != 'authorizationStateReady' || streamerMask) {
      throw StateError('Telegram account is unavailable');
    }
    final chatId=message['chat_id']?.toString();
    if (chatId==null || int.tryParse(chatId)==null ||
        int.tryParse(message['id']?.toString()??'')==null) {
      throw const FormatException('Invalid global message');
    }
    if (chats.containsKey(chatId)) {
      selectChat(chatId);
      _rememberMessage(message);
      notifyListeners();
      return chatId;
    }
    if (_pendingGlobalOpen!=null)throw StateError('A chat is already opening');
    final pending=Completer<String>();
    _pendingGlobalOpen=pending;
    _pendingGlobalChatId=chatId;
    _pendingGlobalMessage=message;
    transport.send({
      '@type':'getChat','chat_id':numericId(chatId),
      '@extra':'mobile-global-open:$_globalSearchEpoch:$chatId',
    });
    return pending.future.timeout(const Duration(seconds:8),onTimeout:(){
      if (identical(_pendingGlobalOpen,pending)) {
        _pendingGlobalOpen=null;
        _pendingGlobalChatId=null;
        _pendingGlobalMessage=null;
      }
      throw StateError('Telegram chat retrieval timed out');
    });
  }

  Future<String> createSecretChatFromPrivate(String chatId) {
    if (authorizationState != 'authorizationStateReady') {
      throw StateError('Telegram account not ready');
    }
    final chat=chats[chatId], type=chat?['type'];
    if (type is! Map || type['@type']!='chatTypePrivate') {
      throw StateError('Secret Chats can start only from private contacts');
    }
    final id=type['user_id'];
    final userId=id is int ? id : int.tryParse(id?.toString()??'');
    if (userId==null || userId<=0 || _pendingSecretCreate!=null) {
      throw StateError('Invalid recipient or ongoing secret chat');
    }
    final pending=Completer<String>();
    _pendingSecretCreate=pending;
    _pendingSecretExtra='mobile-secret-create:${++_sequence}';
    transport.send({
      '@type':'createNewSecretChat','user_id':userId,
      '@extra':_pendingSecretExtra,
    });
    return pending.future.timeout(const Duration(seconds:15),onTimeout:(){
      if (identical(_pendingSecretCreate,pending)){
        _pendingSecretCreate=null;_pendingSecretExtra=null;
      }
      throw StateError('Telegram Secret Chat creation timed out');
    });
  }

  void searchChat(String query) {
    final chat = activeChatId;
    if (chat == null || query.trim().isEmpty || query.length > 200) return;
    searchResults.clear();
    final secret=chats[chat]?['type'] is Map &&
        (chats[chat]?['type'] as Map)['@type']=='chatTypeSecret';
    if(secret){
      final epoch=++_secretSearchEpoch;
      transport.send({
        '@type':'searchSecretMessages','chat_id':numericId(chat),
        'query':query.trim(),'offset':'','limit':50,
        '@extra':'mobile-secret-search:$epoch:$chat',
      });
    }else{
      send('searchChatMessages', {
        'chat_id': numericId(chat),
        'query': query.trim(),
        'sender_id': null,
        'from_message_id': 0,
        'offset': 0,
        'limit': 50,
      });
    }
  }

  static int? fileIdForMessage(TdObject message) {
    final content = message['content'];
    if (content is! Map) return null;
    final kind = content['@type'];
    dynamic file;
    if (kind == 'messagePhoto' && content['photo'] is Map) {
      final sizes = (content['photo'] as Map)['sizes'];
      if (sizes is List && sizes.isNotEmpty) {
        final size = sizes.last;
        if (size is Map) file = size['photo'];
      }
    } else {
      const kinds = <String, String>{
        'messageDocument': 'document',
        'messageVideo': 'video',
        'messageAudio': 'audio',
        'messageVoiceNote': 'voice',
        'messageAnimation': 'animation',
      };
      if (kinds.containsKey(kind)) file = content[kinds[kind]];
    }
    if (file is! Map) return null;
    final id = file['id'];
    return id is int && id > 0 ? id : int.tryParse(id?.toString() ?? '');
  }

  void downloadFile(int fileId) {
    if (fileId <= 0) throw ArgumentError('Invalid TDLib file id');
    send('downloadFile', {
      'file_id': fileId, 'priority': 10,
      'offset': 0, 'limit': 0, 'synchronous': false,
    });
  }

  Future<void> _bindTemplateAccount(String id, int epoch) async {
    final root = _pluginRoot;
    final environment = _pluginEnvironment;
    if (root == null || environment == null ||
        epoch != _pluginAuthorizationEpoch ||
        authorizationState != 'authorizationStateReady') {
      return;
    }
    try {
      await templateExtensions.load(root, environment, accountId: id);
      await foreignQuarantine.load(root, environment, accountId: id);
      if (epoch != _pluginAuthorizationEpoch) return;
      if (Platform.isIOS) {
        // Protect account-scoped, potentially private text templates from iCloud.
        const security = MethodChannel('dyrakdgram/security');
        await security.invokeMethod<void>('excludeFromBackup',
            '$root${Platform.pathSeparator}extensions');
      }
      if (epoch != _pluginAuthorizationEpoch ||
          authorizationState != 'authorizationStateReady') {
        return;
      }
      _pluginAccount = id;
      notifyListeners();
    } catch (_) {
      if (epoch != _pluginAuthorizationEpoch) return;
      templateExtensions.clear();
    foreignQuarantine.clear();
      _pluginAccount = null;
      error = 'Локалните плъгини не могат да бъдат заредени безопасно.';
      notifyListeners();
    }
  }

  Future<ForeignReport?> importForeignPlugin() async {
    if (authorizationState != 'authorizationStateReady' || _pluginAccount == null) {
      throw StateError('Verified Telegram account required');
    }
    final report = await foreignQuarantine.importFromPicker();
    notifyListeners();
    return report;
  }

  Future<void> removeForeignPlugin(String sha256) async {
    if (authorizationState != 'authorizationStateReady' || _pluginAccount == null) {
      throw StateError('Verified Telegram account required');
    }
    await foreignQuarantine.remove(sha256);
    notifyListeners();
  }

  Future<String?> importTemplateExtension() async {
    if (authorizationState != 'authorizationStateReady' ||
        _pluginAccount == null) {
      throw StateError('Verified Telegram account not bound to plugins');
    }
    final id = await templateExtensions.importFromPicker();
    notifyListeners();
    return id;
  }

  Future<void> setTemplateEnabled(String id, bool enabled) async {
    if (authorizationState != 'authorizationStateReady' ||
        _pluginAccount == null) {
      throw StateError('Verified Telegram account not bound to plugins');
    }
    await templateExtensions.setEnabled(id, enabled);
    notifyListeners();
  }

  void clearError() {
    error = null;
    notifyListeners();
  }

  void logOut() {
    signedWasm.reset();
    encryptedVault.lock();
    ghostAccountId = null;
    _sessionGhostArchive = false;
    ghostJournal.setEnabled(false);
    send('logOut');
  }

  static String preview(TdObject message) {
    final content = message['content'];
    if (content is! Map) return '';
    if (content['@type'] == 'messageText') {
      final text = content['text'];
      return text is Map ? (text['text']?.toString() ?? '') : '';
    }
    const labels = <String, String>{
      'messagePhoto': '🖼 Снимка',
      'messageVideo': '🎬 Видео',
      'messageDocument': '📄 Документ',
      'messageAudio': '🎵 Аудио',
      'messageVoiceNote': '🎤 Гласово съобщение',
      'messageSticker': '🎟 Стикер',
    };
    return labels[content['@type']] ?? 'Съобщение';
  }

  List<TdObject> get orderedChats {
    final result = chats.values.toList();
    BigInt order(TdObject chat) {
      final positions = chat['positions'];
      if (positions is! List) return BigInt.zero;
      for (final position in positions) {
        if (position is Map &&
            position['list'] is Map &&
            (position['list'] as Map)['@type'] == 'chatListMain') {
          return BigInt.tryParse(position['order'].toString()) ?? BigInt.zero;
        }
      }
      return BigInt.zero;
    }
    result.removeWhere((chat) => order(chat) == BigInt.zero);
    result.sort((a, b) => order(b).compareTo(order(a)));
    return result;
  }

  void _rememberMessage(TdObject value) {
    final chatId = value['chat_id']?.toString();
    if (chatId == null) return;
    final list = messages.putIfAbsent(chatId, () => <TdObject>[]);
    list.removeWhere((item) => item['id'].toString() == value['id'].toString());
    list.add(value);
    list.sort((a, b) {
      final aId = BigInt.tryParse(a['id'].toString()) ?? BigInt.zero;
      final bId = BigInt.tryParse(b['id'].toString()) ?? BigInt.zero;
      return aId.compareTo(bId);
    });
  }

  void handleEvent(TdObject event) {
    switch (event['@type']) {
      case 'updateAuthorizationState':
        final state = event['authorization_state'];
        final next = state is Map ? state['@type']?.toString() : null;
        if (next == null) break;
        final wasReady = authorizationState == 'authorizationStateReady';
        if (wasReady && next != 'authorizationStateReady') {
          _pluginAuthorizationEpoch++;
          _pluginAccount = null;
          chats.clear();
          messages.clear();
          encryptedVault.lock();
          ghostAccountId = null;
          _sessionGhostArchive = false;
          ghostJournal.setEnabled(false);
          typing.clear();
          searchResults.clear();
          clearGlobalSearch();
          _secretSearchEpoch++;
          if (_pendingSecretCreate!=null){
            _pendingSecretCreate!.completeError(StateError('Telegram session closed'));
            _pendingSecretCreate=null;
            _pendingSecretExtra=null;
          }
          completedFiles.clear();
          templateExtensions.clear();
          foreignQuarantine.clear();
          signedWasm.reset();
          activeChatId = null;
          pendingReplyMessageId = null;
        }
        authorizationState = next;
        _updateAuthCodeDelivery(state, next);
        error = null;
        if (next == 'authorizationStateReady') {
          loadChats();
          if (!wasReady) {
            _pluginAuthorizationEpoch++;
            templateExtensions.clear();
            foreignQuarantine.clear();
            signedWasm.reset();
            _pluginAccount = null;
            transport.send({
              '@type': 'getMe',
              '@extra': 'dyrak-plugin-account-$_pluginAuthorizationEpoch',
            });
          }
        }
      case 'updateConnectionState':
        final state = event['state'];
        if (state is Map) connectionState = state['@type']?.toString() ?? '';
      case 'user':
        final extra = event['@extra'];
        final expected = 'dyrak-plugin-account-$_pluginAuthorizationEpoch';
        if (extra == expected &&
            authorizationState == 'authorizationStateReady' &&
            event['id'] != null) {
          final id = event['id'].toString();
          if (RegExp(r'^[1-9][0-9]{0,18}$').hasMatch(id)) {
            ghostAccountId = id;
            unawaited(_bindTemplateAccount(id, _pluginAuthorizationEpoch));
          }
        }
        if (event['@extra'] == 'dyrak-saved-me' && event['id'] != null) {
          transport.send({
            '@type': 'createPrivateChat',
            'user_id': numericId(event['id'].toString()),
            'force': true,
            '@extra': 'dyrak-saved-chat',
          });
        }
      case 'chats':
        for (final id in (event['chat_ids'] as List? ?? [])) {
          send('getChat', {'chat_id': numericId(id.toString())});
        }
      case 'chat':
        if (event['id'] != null) {
          chats[event['id'].toString()] = Map<String, dynamic>.from(event);
          if (event['@extra']==_pendingSecretExtra &&
              event['type'] is Map &&
              (event['type'] as Map)['@type']=='chatTypeSecret' &&
              _pendingSecretCreate!=null) {
            final pending=_pendingSecretCreate!;
            _pendingSecretCreate=null;
            _pendingSecretExtra=null;
            pending.complete(event['id'].toString());
          }
          final id=event['id'].toString();
          if (_pendingGlobalOpen!=null && id==_pendingGlobalChatId &&
              event['@extra']=='mobile-global-open:$_globalSearchEpoch:$id') {
            final pending=_pendingGlobalOpen!;
            final message=_pendingGlobalMessage;
            _pendingGlobalOpen=null;
            _pendingGlobalChatId=null;
            _pendingGlobalMessage=null;
            selectChat(id);
            if(message!=null)_rememberMessage(message);
            pending.complete(id);
          }
          if (event['@extra'] == 'dyrak-saved-chat') {
            signedWasm.cancelActive('Chat changed');
            activeChatId = event['id'].toString();
            _requestHistory(activeChatId!, 0);
          }
        }
      case 'updateUserChatAction':
        final id = event['chat_id']?.toString();
        final action = event['action'];
        if (id != null && action is Map) {
          typing[id] = action['@type'] == 'chatActionTyping';
        }
      case 'foundMessages':
        if (event['@extra'] == 'mobile-global-search:$_globalSearchEpoch' &&
            authorizationState == 'authorizationStateReady' && !streamerMask &&
            globalSearchLoading) {
          globalSearchLoading = false;
          for (final msg in (event['messages'] as List? ?? [])) {
            if (msg is Map && msg['chat_id'] != null && msg['id'] != null) {
              final key = "${msg['chat_id']}:${msg['id']}";
              if (_globalResultIds.add(key)) {
                globalSearchResults.add(Map<String,dynamic>.from(msg));
              }
            }
          }
          final next=event['next_offset'];
          globalSearchNextOffset=next is String && next.length<=2048
              ? next : '';
        } else if (event['@extra'] ==
            'mobile-secret-search:$_secretSearchEpoch:$activeChatId' &&
            authorizationState=='authorizationStateReady') {
          for (final msg in (event['messages'] as List? ?? [])) {
            if(msg is Map && msg['id'] != null){
              searchResults[msg['id'].toString()]=Map<String,dynamic>.from(msg);
            }
          }
        }
      case 'foundChatMessages':
        for (final msg in (event['messages'] as List? ?? [])) {
          if (msg is Map && msg['id'] != null) {
            searchResults[msg['id'].toString()] = Map<String, dynamic>.from(msg);
          }
        }
      case 'updateFile':
        final file = event['file'];
        if (file is Map && file['id'] is int && file['local'] is Map) {
          final local = file['local'] as Map;
          if (local['is_downloading_completed'] == true &&
              local['path'] is String && (local['path'] as String).isNotEmpty) {
            completedFiles[file['id'] as int] = local['path'] as String;
          }
        }
      case 'updateNewChat':
        final chat = event['chat'];
        if (chat is Map && chat['id'] != null) {
          chats[chat['id'].toString()] = Map<String, dynamic>.from(chat);
        }
      case 'updateChatTitle':
        final chat = chats[event['chat_id'].toString()];
        if (chat != null) chat['title'] = event['title'];
      case 'updateChatPosition':
        final chat = chats[event['chat_id'].toString()];
        if (chat != null && event['position'] is Map) {
          final position = Map<String, dynamic>.from(event['position'] as Map);
          final positions = List<dynamic>.from(chat['positions'] as List? ?? []);
          positions.removeWhere((p) => p is Map &&
              p['list'] is Map &&
              position['list'] is Map &&
              (p['list'] as Map)['@type'] ==
                  (position['list'] as Map)['@type']);
          positions.add(position);
          chat['positions'] = positions;
        }
      case 'updateChatHasProtectedContent':
        final id = event['chat_id']?.toString();
        final current = chats[id];
        if (current != null) {
          current['has_protected_content'] =
              event['has_protected_content'] == true;
        }
        if (id != null && event['has_protected_content'] == true) {
          ghostJournal.clearChat(id);
          if (encryptedVault.unlocked) {
            unawaited(encryptedVault.clearChat(id).then((_) {
              notifyListeners();
            }).catchError((Object _) {
              error = 'Криптираният архив не можа да бъде изчистен.';
              notifyListeners();
            }));
          }
        }
      case 'updateChatLastMessage':
        final chat = chats[event['chat_id'].toString()];
        if (chat != null) {
          chat['last_message'] = event['last_message'];
          if (event['positions'] is List) chat['positions'] = event['positions'];
        }
      case 'updateChatReadInbox':
        final chat = chats[event['chat_id'].toString()];
        if (chat != null) chat['unread_count'] = event['unread_count'];
      case 'updateMessageContent':
        final chatId = event['chat_id']?.toString();
        final id = event['message_id']?.toString();
        final loaded = messages[chatId];
        if (chatId != null && id != null && loaded != null &&
            event['new_content'] is Map) {
          final index = loaded.indexWhere((msg) => msg['id'].toString() == id);
          if (index >= 0) {
            final old = loaded[index];
            final newContent = Map<String, dynamic>.from(event['new_content'] as Map);
            final oldText = old['content'] is Map &&
                (old['content'] as Map)['@type'] == 'messageText'
                ? (old['content'] as Map)['text'] : null;
            final nextText = newContent['@type'] == 'messageText'
                ? newContent['text'] : null;
            if (oldText is Map && nextText is Map &&
                oldText['text'] != nextText['text']) {
              ghostJournal.captureEdited(old, chats[chatId]);
            }
            loaded[index] = <String,dynamic>{...old, 'content': newContent};
          }
        }
      case 'updateMessageEdited':
        final chatId = event['chat_id']?.toString();
        final id = event['message_id']?.toString();
        final loaded = messages[chatId];
        if (loaded != null && id != null) {
          final index = loaded.indexWhere((msg) => msg['id'].toString() == id);
          if (index >= 0) loaded[index]['edit_date'] = event['edit_date'];
        }
      case 'updateNewMessage':
        if (event['message'] is Map) {
          _rememberMessage(Map<String, dynamic>.from(event['message'] as Map));
          if (event['message']['chat_id']?.toString() == activeChatId) {
            _markRead(activeChatId!);
          }
        }
      case 'messages':
        final extra = event['@extra']?.toString() ?? '';
        if (extra.startsWith('history:') && event['messages'] is List) {
          for (final message in event['messages'] as List) {
            if (message is Map) {
              _rememberMessage(Map<String, dynamic>.from(message));
            }
          }
          final active = activeChatId;
          if (active != null) _markRead(active);
        }
      case 'updateMessageSendSucceeded':
        final msg = event['message'];
        if (msg is Map) {
          final chatId = msg['chat_id']?.toString();
          messages[chatId]?.removeWhere(
              (m) => m['id'].toString() == event['old_message_id'].toString());
          _rememberMessage(Map<String, dynamic>.from(msg));
        }
      case 'updateMessageSendFailed':
        error = 'Telegram не успя да изпрати съобщението.';
      case 'updateDeleteMessages':
        final id = event['chat_id']?.toString();
        final deleted = (event['message_ids'] as List? ?? [])
            .map((e) => e.toString()).toSet();
        if (id != null && event['is_permanent'] == true &&
            event['from_cache'] != true) {
          ghostJournal.captureDeleted(
              id, deleted, messages[id] ?? <TdObject>[], chats[id]);
        }
        messages[id]?.removeWhere((m) => deleted.contains(m['id'].toString()));
      case 'error':
        if (_pendingSecretCreate!=null && event['@extra']==_pendingSecretExtra){
          final pending=_pendingSecretCreate!;
          _pendingSecretCreate=null;_pendingSecretExtra=null;
          pending.completeError(StateError('Telegram rejected the Secret Chat request'));
        }
        if (event['@extra']=='mobile-global-search:$_globalSearchEpoch') {
          globalSearchLoading=false;
        }
        error = event['message']?.toString() ?? 'Telegram върна грешка.';
      case 'nativeError':
        error = 'Нативната TDLib спря неочаквано.';
    }
    notifyListeners();
  }

  Future<void> shutdown() async {
    _codeResendTimer?.cancel();
    encryptedVault.lock();
    ghostJournal.setEnabled(false);
    signedWasm.reset();
    await _subscription?.cancel();
    await transport.stop();
  }
}

).hasMatch(field)) {
      throw const FormatException('Въведи валиден международен номер, например +359888123456.');
    }
    if (authorizationState == 'authorizationStateWaitCode' &&
        (field.length > 64 || RegExp(r'[\x00-\x1f\x7f]').hasMatch(field))) {
      throw const FormatException('Въведи валиден код за потвърждение.');
    }
    switch (authorizationState) {
      case 'authorizationStateWaitPhoneNumber':
        send('setAuthenticationPhoneNumber', {'phone_number': field});
      case 'authorizationStateWaitCode':
        send('checkAuthenticationCode', {'code': field});
      case 'authorizationStateWaitPassword':
        send('checkAuthenticationPassword', {'password': value});
      case 'authorizationStateWaitEmailAddress':
        send('setAuthenticationEmailAddress', {'email_address': field});
      case 'authorizationStateWaitEmailCode':
        send('checkAuthenticationEmailCode', {
          'code': {'@type': 'emailAddressAuthenticationCode', 'code': field}
        });
      case 'authorizationStateWaitRegistration':
        send('registerUser', {'first_name': field, 'last_name': lastName.trim()});
      default:
        throw StateError('Not an authorization input state');
    }
  }

  void loadChats() {
    if (authorizationState != 'authorizationStateReady') return;
    send('loadChats', {
      'chat_list': {'@type': 'chatListMain'},
      'limit': 50,
    });
    send('getChats', {
      'chat_list': {'@type': 'chatListMain'},
      'limit': 50,
    });
  }

  void selectChat(String id) {
    if (!chats.containsKey(id)) throw ArgumentError('Unknown chat');
    signedWasm.cancelActive('Chat changed');
    _secretSearchEpoch++;
    searchResults.clear();
    activeChatId = id;
    messages.putIfAbsent(id, () => <TdObject>[]);
    _requestHistory(id, 0);
    _markRead(id);
    notifyListeners();
  }

  void _requestHistory(String id, int fromId) {
    transport.send(<String, dynamic>{
      '@type': 'getChatHistory',
      'chat_id': numericId(id),
      'from_message_id': fromId,
      'offset': fromId == 0 ? 0 : 1,
      'limit': 40,
      'only_local': false,
      '@extra': 'history:$id',
    });
  }

  void loadOlder() {
    final id = activeChatId;
    if (id == null) return;
    final items = messages[id] ?? [];
    if (items.isEmpty) return;
    final oldest = items
        .map((item) => int.tryParse(item['id'].toString()) ?? 0)
        .where((v) => v > 0)
        .fold<int>(0, (previous, value) =>
            previous == 0 || value < previous ? value : previous);
    if (oldest > 0) _requestHistory(id, oldest);
  }

  void sendText(String text, {String? replyToMessageId, DateTime? scheduledAt}) {
    if (authorizationState != 'authorizationStateReady' ||
        activeChatId == null) {
      throw StateError('No active authorized chat');
    }
    final trimmed = text.trim();
    if (trimmed.isEmpty || trimmed.runes.length > 4096) {
      throw const FormatException('Съобщението трябва да е от 1 до 4096 знака.');
    }
    // Validate before touching TDLib, and never silently fall back to an
    // immediate send if scheduling is invalid or unsupported by the server.
    final scheduleOptions = scheduledAt == null
        ? null : MessageSchedule.options(scheduledAt);
    send('sendMessage', {
      'chat_id': numericId(activeChatId!),
      if (scheduleOptions != null) 'options': scheduleOptions,
      if (replyToMessageId != null)
        'reply_to': {
          '@type': 'inputMessageReplyToMessage',
          'message_id': numericId(replyToMessageId),
        },
      'input_message_content': {
        '@type': 'inputMessageText',
        'text': {'@type': 'formattedText', 'text': trimmed, 'entities': []},
      },
    });
  }

  void reply(String messageId) {
    if (activeChatId == null) throw StateError('No selected chat');
    pendingReplyMessageId = messageId;
    notifyListeners();
  }

  void clearReply() {
    pendingReplyMessageId = null;
    notifyListeners();
  }

  void editText(String messageId, String newText) {
    final chat = activeChatId;
    final text = newText.trim();
    if (chat == null || text.isEmpty || text.runes.length > 4096) {
      throw const FormatException('Invalid message edit');
    }
    send('editMessageText', {
      'chat_id': numericId(chat),
      'message_id': numericId(messageId),
      'input_message_content': {
        '@type': 'inputMessageText',
        'text': {'@type': 'formattedText', 'text': text, 'entities': []},
      },
    });
  }

  void deleteMessage(String messageId, {bool revoke = true}) {
    final chat = activeChatId;
    if (chat == null) throw StateError('No selected chat');
    send('deleteMessages', {
      'chat_id': numericId(chat),
      'message_ids': [numericId(messageId)],
      'revoke': revoke,
    });
  }

  void addReaction(String messageId, String emoji) {
    final chat = activeChatId;
    if (chat == null || emoji.isEmpty) throw ArgumentError('Invalid reaction');
    const allowed = ['👍', '❤️', '🔥', '😂', '😮', '😢', '👏', '🎉'];
    if (!allowed.contains(emoji)) throw ArgumentError('Unsupported emoji reaction');
    send('addMessageReaction', {
      'chat_id': numericId(chat),
      'message_id': numericId(messageId),
      'reaction_type': {'@type': 'reactionTypeEmoji', 'emoji': emoji},
      'is_big': false,
      'update_recent_reactions': false,
    });
  }

  void forwardMessage(String messageId, String destinationChatId) {
    final chat = activeChatId;
    if (chat == null || !chats.containsKey(destinationChatId)) {
      throw ArgumentError('Forward destination must be a loaded chat');
    }
    send('forwardMessages', {
      'chat_id': numericId(destinationChatId),
      'from_chat_id': numericId(chat),
      'message_ids': [numericId(messageId)],
      'send_copy': false,
      'remove_caption': false,
    });
  }

  void setTyping(bool value) {
    if (suppressTyping) return;
    final chat = activeChatId;
    if (chat == null) return;
    send('sendChatAction', {
      'chat_id': numericId(chat),
      'action': {'@type': value ? 'chatActionTyping' : 'chatActionCancel'},
    });
  }

  void openSavedMessages() => transport.send({
        '@type': 'getMe',
        '@extra': 'dyrak-saved-me',
      });

  void clearGlobalSearch() {
    _globalSearchEpoch++;
    globalSearchQuery = '';
    globalSearchNextOffset = '';
    globalSearchLoading = false;
    globalSearchResults.clear();
    _globalResultIds.clear();
    if (_pendingGlobalOpen != null) {
      _pendingGlobalOpen!.completeError(StateError('Global search cancelled'));
    }
    _pendingGlobalOpen = null;
    _pendingGlobalChatId = null;
    _pendingGlobalMessage = null;
    notifyListeners();
  }

  void searchAllMessages(String query) {
    final trimmed = query.trim();
    if (authorizationState != 'authorizationStateReady' || streamerMask ||
        trimmed.runes.length < 2 || trimmed.runes.length > 200 ||
        RegExp(r'[\x00-\x1f\x7f]').hasMatch(trimmed)) {
      throw const FormatException('Въведи между 2 и 200 символа.');
    }
    clearGlobalSearch();
    globalSearchQuery=trimmed;
    loadMoreGlobalMessages(first:true);
  }

  void loadMoreGlobalMessages({bool first=false}) {
    if (authorizationState != 'authorizationStateReady' || streamerMask ||
        globalSearchQuery.isEmpty || globalSearchLoading ||
        (!first && globalSearchNextOffset.isEmpty)) {
      return;
    }
    final offset=first ? '' : globalSearchNextOffset;
    globalSearchLoading=true;
    transport.send({
      '@type':'searchMessages','query':globalSearchQuery,
      'offset':offset,'limit':40,'min_date':0,'max_date':0,
      '@extra':'mobile-global-search:$_globalSearchEpoch',
    });
    notifyListeners();
  }

  Future<String> openGlobalSearchResult(TdObject message) async {
    if (authorizationState != 'authorizationStateReady' || streamerMask) {
      throw StateError('Telegram account is unavailable');
    }
    final chatId=message['chat_id']?.toString();
    if (chatId==null || int.tryParse(chatId)==null ||
        int.tryParse(message['id']?.toString()??'')==null) {
      throw const FormatException('Invalid global message');
    }
    if (chats.containsKey(chatId)) {
      selectChat(chatId);
      _rememberMessage(message);
      notifyListeners();
      return chatId;
    }
    if (_pendingGlobalOpen!=null)throw StateError('A chat is already opening');
    final pending=Completer<String>();
    _pendingGlobalOpen=pending;
    _pendingGlobalChatId=chatId;
    _pendingGlobalMessage=message;
    transport.send({
      '@type':'getChat','chat_id':numericId(chatId),
      '@extra':'mobile-global-open:$_globalSearchEpoch:$chatId',
    });
    return pending.future.timeout(const Duration(seconds:8),onTimeout:(){
      if (identical(_pendingGlobalOpen,pending)) {
        _pendingGlobalOpen=null;
        _pendingGlobalChatId=null;
        _pendingGlobalMessage=null;
      }
      throw StateError('Telegram chat retrieval timed out');
    });
  }

  Future<String> createSecretChatFromPrivate(String chatId) {
    if (authorizationState != 'authorizationStateReady') {
      throw StateError('Telegram account not ready');
    }
    final chat=chats[chatId], type=chat?['type'];
    if (type is! Map || type['@type']!='chatTypePrivate') {
      throw StateError('Secret Chats can start only from private contacts');
    }
    final id=type['user_id'];
    final userId=id is int ? id : int.tryParse(id?.toString()??'');
    if (userId==null || userId<=0 || _pendingSecretCreate!=null) {
      throw StateError('Invalid recipient or ongoing secret chat');
    }
    final pending=Completer<String>();
    _pendingSecretCreate=pending;
    _pendingSecretExtra='mobile-secret-create:${++_sequence}';
    transport.send({
      '@type':'createNewSecretChat','user_id':userId,
      '@extra':_pendingSecretExtra,
    });
    return pending.future.timeout(const Duration(seconds:15),onTimeout:(){
      if (identical(_pendingSecretCreate,pending)){
        _pendingSecretCreate=null;_pendingSecretExtra=null;
      }
      throw StateError('Telegram Secret Chat creation timed out');
    });
  }

  void searchChat(String query) {
    final chat = activeChatId;
    if (chat == null || query.trim().isEmpty || query.length > 200) return;
    searchResults.clear();
    final secret=chats[chat]?['type'] is Map &&
        (chats[chat]?['type'] as Map)['@type']=='chatTypeSecret';
    if(secret){
      final epoch=++_secretSearchEpoch;
      transport.send({
        '@type':'searchSecretMessages','chat_id':numericId(chat),
        'query':query.trim(),'offset':'','limit':50,
        '@extra':'mobile-secret-search:$epoch:$chat',
      });
    }else{
      send('searchChatMessages', {
        'chat_id': numericId(chat),
        'query': query.trim(),
        'sender_id': null,
        'from_message_id': 0,
        'offset': 0,
        'limit': 50,
      });
    }
  }

  static int? fileIdForMessage(TdObject message) {
    final content = message['content'];
    if (content is! Map) return null;
    final kind = content['@type'];
    dynamic file;
    if (kind == 'messagePhoto' && content['photo'] is Map) {
      final sizes = (content['photo'] as Map)['sizes'];
      if (sizes is List && sizes.isNotEmpty) {
        final size = sizes.last;
        if (size is Map) file = size['photo'];
      }
    } else {
      const kinds = <String, String>{
        'messageDocument': 'document',
        'messageVideo': 'video',
        'messageAudio': 'audio',
        'messageVoiceNote': 'voice',
        'messageAnimation': 'animation',
      };
      if (kinds.containsKey(kind)) file = content[kinds[kind]];
    }
    if (file is! Map) return null;
    final id = file['id'];
    return id is int && id > 0 ? id : int.tryParse(id?.toString() ?? '');
  }

  void downloadFile(int fileId) {
    if (fileId <= 0) throw ArgumentError('Invalid TDLib file id');
    send('downloadFile', {
      'file_id': fileId, 'priority': 10,
      'offset': 0, 'limit': 0, 'synchronous': false,
    });
  }

  Future<void> _bindTemplateAccount(String id, int epoch) async {
    final root = _pluginRoot;
    final environment = _pluginEnvironment;
    if (root == null || environment == null ||
        epoch != _pluginAuthorizationEpoch ||
        authorizationState != 'authorizationStateReady') {
      return;
    }
    try {
      await templateExtensions.load(root, environment, accountId: id);
      await foreignQuarantine.load(root, environment, accountId: id);
      if (epoch != _pluginAuthorizationEpoch) return;
      if (Platform.isIOS) {
        // Protect account-scoped, potentially private text templates from iCloud.
        const security = MethodChannel('dyrakdgram/security');
        await security.invokeMethod<void>('excludeFromBackup',
            '$root${Platform.pathSeparator}extensions');
      }
      if (epoch != _pluginAuthorizationEpoch ||
          authorizationState != 'authorizationStateReady') {
        return;
      }
      _pluginAccount = id;
      notifyListeners();
    } catch (_) {
      if (epoch != _pluginAuthorizationEpoch) return;
      templateExtensions.clear();
    foreignQuarantine.clear();
      _pluginAccount = null;
      error = 'Локалните плъгини не могат да бъдат заредени безопасно.';
      notifyListeners();
    }
  }

  Future<ForeignReport?> importForeignPlugin() async {
    if (authorizationState != 'authorizationStateReady' || _pluginAccount == null) {
      throw StateError('Verified Telegram account required');
    }
    final report = await foreignQuarantine.importFromPicker();
    notifyListeners();
    return report;
  }

  Future<void> removeForeignPlugin(String sha256) async {
    if (authorizationState != 'authorizationStateReady' || _pluginAccount == null) {
      throw StateError('Verified Telegram account required');
    }
    await foreignQuarantine.remove(sha256);
    notifyListeners();
  }

  Future<String?> importTemplateExtension() async {
    if (authorizationState != 'authorizationStateReady' ||
        _pluginAccount == null) {
      throw StateError('Verified Telegram account not bound to plugins');
    }
    final id = await templateExtensions.importFromPicker();
    notifyListeners();
    return id;
  }

  Future<void> setTemplateEnabled(String id, bool enabled) async {
    if (authorizationState != 'authorizationStateReady' ||
        _pluginAccount == null) {
      throw StateError('Verified Telegram account not bound to plugins');
    }
    await templateExtensions.setEnabled(id, enabled);
    notifyListeners();
  }

  void clearError() {
    error = null;
    notifyListeners();
  }

  void logOut() {
    signedWasm.reset();
    encryptedVault.lock();
    ghostAccountId = null;
    _sessionGhostArchive = false;
    ghostJournal.setEnabled(false);
    send('logOut');
  }

  static String preview(TdObject message) {
    final content = message['content'];
    if (content is! Map) return '';
    if (content['@type'] == 'messageText') {
      final text = content['text'];
      return text is Map ? (text['text']?.toString() ?? '') : '';
    }
    const labels = <String, String>{
      'messagePhoto': '🖼 Снимка',
      'messageVideo': '🎬 Видео',
      'messageDocument': '📄 Документ',
      'messageAudio': '🎵 Аудио',
      'messageVoiceNote': '🎤 Гласово съобщение',
      'messageSticker': '🎟 Стикер',
    };
    return labels[content['@type']] ?? 'Съобщение';
  }

  List<TdObject> get orderedChats {
    final result = chats.values.toList();
    BigInt order(TdObject chat) {
      final positions = chat['positions'];
      if (positions is! List) return BigInt.zero;
      for (final position in positions) {
        if (position is Map &&
            position['list'] is Map &&
            (position['list'] as Map)['@type'] == 'chatListMain') {
          return BigInt.tryParse(position['order'].toString()) ?? BigInt.zero;
        }
      }
      return BigInt.zero;
    }
    result.removeWhere((chat) => order(chat) == BigInt.zero);
    result.sort((a, b) => order(b).compareTo(order(a)));
    return result;
  }

  void _rememberMessage(TdObject value) {
    final chatId = value['chat_id']?.toString();
    if (chatId == null) return;
    final list = messages.putIfAbsent(chatId, () => <TdObject>[]);
    list.removeWhere((item) => item['id'].toString() == value['id'].toString());
    list.add(value);
    list.sort((a, b) {
      final aId = BigInt.tryParse(a['id'].toString()) ?? BigInt.zero;
      final bId = BigInt.tryParse(b['id'].toString()) ?? BigInt.zero;
      return aId.compareTo(bId);
    });
  }

  void handleEvent(TdObject event) {
    switch (event['@type']) {
      case 'updateAuthorizationState':
        final state = event['authorization_state'];
        final next = state is Map ? state['@type']?.toString() : null;
        if (next == null) break;
        final wasReady = authorizationState == 'authorizationStateReady';
        if (wasReady && next != 'authorizationStateReady') {
          _pluginAuthorizationEpoch++;
          _pluginAccount = null;
          chats.clear();
          messages.clear();
          encryptedVault.lock();
          ghostAccountId = null;
          _sessionGhostArchive = false;
          ghostJournal.setEnabled(false);
          typing.clear();
          searchResults.clear();
          clearGlobalSearch();
          _secretSearchEpoch++;
          if (_pendingSecretCreate!=null){
            _pendingSecretCreate!.completeError(StateError('Telegram session closed'));
            _pendingSecretCreate=null;
            _pendingSecretExtra=null;
          }
          completedFiles.clear();
          templateExtensions.clear();
          foreignQuarantine.clear();
          signedWasm.reset();
          activeChatId = null;
          pendingReplyMessageId = null;
        }
        authorizationState = next;
        error = null;
        if (next == 'authorizationStateReady') {
          loadChats();
          if (!wasReady) {
            _pluginAuthorizationEpoch++;
            templateExtensions.clear();
            foreignQuarantine.clear();
            signedWasm.reset();
            _pluginAccount = null;
            transport.send({
              '@type': 'getMe',
              '@extra': 'dyrak-plugin-account-$_pluginAuthorizationEpoch',
            });
          }
        }
      case 'updateConnectionState':
        final state = event['state'];
        if (state is Map) connectionState = state['@type']?.toString() ?? '';
      case 'user':
        final extra = event['@extra'];
        final expected = 'dyrak-plugin-account-$_pluginAuthorizationEpoch';
        if (extra == expected &&
            authorizationState == 'authorizationStateReady' &&
            event['id'] != null) {
          final id = event['id'].toString();
          if (RegExp(r'^[1-9][0-9]{0,18}$').hasMatch(id)) {
            ghostAccountId = id;
            unawaited(_bindTemplateAccount(id, _pluginAuthorizationEpoch));
          }
        }
        if (event['@extra'] == 'dyrak-saved-me' && event['id'] != null) {
          transport.send({
            '@type': 'createPrivateChat',
            'user_id': numericId(event['id'].toString()),
            'force': true,
            '@extra': 'dyrak-saved-chat',
          });
        }
      case 'chats':
        for (final id in (event['chat_ids'] as List? ?? [])) {
          send('getChat', {'chat_id': numericId(id.toString())});
        }
      case 'chat':
        if (event['id'] != null) {
          chats[event['id'].toString()] = Map<String, dynamic>.from(event);
          if (event['@extra']==_pendingSecretExtra &&
              event['type'] is Map &&
              (event['type'] as Map)['@type']=='chatTypeSecret' &&
              _pendingSecretCreate!=null) {
            final pending=_pendingSecretCreate!;
            _pendingSecretCreate=null;
            _pendingSecretExtra=null;
            pending.complete(event['id'].toString());
          }
          final id=event['id'].toString();
          if (_pendingGlobalOpen!=null && id==_pendingGlobalChatId &&
              event['@extra']=='mobile-global-open:$_globalSearchEpoch:$id') {
            final pending=_pendingGlobalOpen!;
            final message=_pendingGlobalMessage;
            _pendingGlobalOpen=null;
            _pendingGlobalChatId=null;
            _pendingGlobalMessage=null;
            selectChat(id);
            if(message!=null)_rememberMessage(message);
            pending.complete(id);
          }
          if (event['@extra'] == 'dyrak-saved-chat') {
            signedWasm.cancelActive('Chat changed');
            activeChatId = event['id'].toString();
            _requestHistory(activeChatId!, 0);
          }
        }
      case 'updateUserChatAction':
        final id = event['chat_id']?.toString();
        final action = event['action'];
        if (id != null && action is Map) {
          typing[id] = action['@type'] == 'chatActionTyping';
        }
      case 'foundMessages':
        if (event['@extra'] == 'mobile-global-search:$_globalSearchEpoch' &&
            authorizationState == 'authorizationStateReady' && !streamerMask &&
            globalSearchLoading) {
          globalSearchLoading = false;
          for (final msg in (event['messages'] as List? ?? [])) {
            if (msg is Map && msg['chat_id'] != null && msg['id'] != null) {
              final key = "${msg['chat_id']}:${msg['id']}";
              if (_globalResultIds.add(key)) {
                globalSearchResults.add(Map<String,dynamic>.from(msg));
              }
            }
          }
          final next=event['next_offset'];
          globalSearchNextOffset=next is String && next.length<=2048
              ? next : '';
        } else if (event['@extra'] ==
            'mobile-secret-search:$_secretSearchEpoch:$activeChatId' &&
            authorizationState=='authorizationStateReady') {
          for (final msg in (event['messages'] as List? ?? [])) {
            if(msg is Map && msg['id'] != null){
              searchResults[msg['id'].toString()]=Map<String,dynamic>.from(msg);
            }
          }
        }
      case 'foundChatMessages':
        for (final msg in (event['messages'] as List? ?? [])) {
          if (msg is Map && msg['id'] != null) {
            searchResults[msg['id'].toString()] = Map<String, dynamic>.from(msg);
          }
        }
      case 'updateFile':
        final file = event['file'];
        if (file is Map && file['id'] is int && file['local'] is Map) {
          final local = file['local'] as Map;
          if (local['is_downloading_completed'] == true &&
              local['path'] is String && (local['path'] as String).isNotEmpty) {
            completedFiles[file['id'] as int] = local['path'] as String;
          }
        }
      case 'updateNewChat':
        final chat = event['chat'];
        if (chat is Map && chat['id'] != null) {
          chats[chat['id'].toString()] = Map<String, dynamic>.from(chat);
        }
      case 'updateChatTitle':
        final chat = chats[event['chat_id'].toString()];
        if (chat != null) chat['title'] = event['title'];
      case 'updateChatPosition':
        final chat = chats[event['chat_id'].toString()];
        if (chat != null && event['position'] is Map) {
          final position = Map<String, dynamic>.from(event['position'] as Map);
          final positions = List<dynamic>.from(chat['positions'] as List? ?? []);
          positions.removeWhere((p) => p is Map &&
              p['list'] is Map &&
              position['list'] is Map &&
              (p['list'] as Map)['@type'] ==
                  (position['list'] as Map)['@type']);
          positions.add(position);
          chat['positions'] = positions;
        }
      case 'updateChatHasProtectedContent':
        final id = event['chat_id']?.toString();
        final current = chats[id];
        if (current != null) {
          current['has_protected_content'] =
              event['has_protected_content'] == true;
        }
        if (id != null && event['has_protected_content'] == true) {
          ghostJournal.clearChat(id);
          if (encryptedVault.unlocked) {
            unawaited(encryptedVault.clearChat(id).then((_) {
              notifyListeners();
            }).catchError((Object _) {
              error = 'Криптираният архив не можа да бъде изчистен.';
              notifyListeners();
            }));
          }
        }
      case 'updateChatLastMessage':
        final chat = chats[event['chat_id'].toString()];
        if (chat != null) {
          chat['last_message'] = event['last_message'];
          if (event['positions'] is List) chat['positions'] = event['positions'];
        }
      case 'updateChatReadInbox':
        final chat = chats[event['chat_id'].toString()];
        if (chat != null) chat['unread_count'] = event['unread_count'];
      case 'updateMessageContent':
        final chatId = event['chat_id']?.toString();
        final id = event['message_id']?.toString();
        final loaded = messages[chatId];
        if (chatId != null && id != null && loaded != null &&
            event['new_content'] is Map) {
          final index = loaded.indexWhere((msg) => msg['id'].toString() == id);
          if (index >= 0) {
            final old = loaded[index];
            final newContent = Map<String, dynamic>.from(event['new_content'] as Map);
            final oldText = old['content'] is Map &&
                (old['content'] as Map)['@type'] == 'messageText'
                ? (old['content'] as Map)['text'] : null;
            final nextText = newContent['@type'] == 'messageText'
                ? newContent['text'] : null;
            if (oldText is Map && nextText is Map &&
                oldText['text'] != nextText['text']) {
              ghostJournal.captureEdited(old, chats[chatId]);
            }
            loaded[index] = <String,dynamic>{...old, 'content': newContent};
          }
        }
      case 'updateMessageEdited':
        final chatId = event['chat_id']?.toString();
        final id = event['message_id']?.toString();
        final loaded = messages[chatId];
        if (loaded != null && id != null) {
          final index = loaded.indexWhere((msg) => msg['id'].toString() == id);
          if (index >= 0) loaded[index]['edit_date'] = event['edit_date'];
        }
      case 'updateNewMessage':
        if (event['message'] is Map) {
          _rememberMessage(Map<String, dynamic>.from(event['message'] as Map));
          if (event['message']['chat_id']?.toString() == activeChatId) {
            _markRead(activeChatId!);
          }
        }
      case 'messages':
        final extra = event['@extra']?.toString() ?? '';
        if (extra.startsWith('history:') && event['messages'] is List) {
          for (final message in event['messages'] as List) {
            if (message is Map) {
              _rememberMessage(Map<String, dynamic>.from(message));
            }
          }
          final active = activeChatId;
          if (active != null) _markRead(active);
        }
      case 'updateMessageSendSucceeded':
        final msg = event['message'];
        if (msg is Map) {
          final chatId = msg['chat_id']?.toString();
          messages[chatId]?.removeWhere(
              (m) => m['id'].toString() == event['old_message_id'].toString());
          _rememberMessage(Map<String, dynamic>.from(msg));
        }
      case 'updateMessageSendFailed':
        error = 'Telegram не успя да изпрати съобщението.';
      case 'updateDeleteMessages':
        final id = event['chat_id']?.toString();
        final deleted = (event['message_ids'] as List? ?? [])
            .map((e) => e.toString()).toSet();
        if (id != null && event['is_permanent'] == true &&
            event['from_cache'] != true) {
          ghostJournal.captureDeleted(
              id, deleted, messages[id] ?? <TdObject>[], chats[id]);
        }
        messages[id]?.removeWhere((m) => deleted.contains(m['id'].toString()));
      case 'error':
        if (_pendingSecretCreate!=null && event['@extra']==_pendingSecretExtra){
          final pending=_pendingSecretCreate!;
          _pendingSecretCreate=null;_pendingSecretExtra=null;
          pending.completeError(StateError('Telegram rejected the Secret Chat request'));
        }
        if (event['@extra']=='mobile-global-search:$_globalSearchEpoch') {
          globalSearchLoading=false;
        }
        error = event['message']?.toString() ?? 'Telegram върна грешка.';
      case 'nativeError':
        error = 'Нативната TDLib спря неочаквано.';
    }
    notifyListeners();
  }

  Future<void> shutdown() async {
    encryptedVault.lock();
    ghostJournal.setEnabled(false);
    signedWasm.reset();
    await _subscription?.cancel();
    await transport.stop();
  }
}

