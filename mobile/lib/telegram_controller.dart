import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:path_provider/path_provider.dart';

import 'td_transport.dart';

abstract class DatabaseKeyStore {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
}

class DeviceKeyStore implements DatabaseKeyStore {
  const DeviceKeyStore();
  static const _storage = FlutterSecureStorage();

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
        _supportDirectory = supportDirectory ?? _defaultSupportDirectory;

  final TdTransport transport;
  final DatabaseKeyStore _keyStore;
  final Future<String> Function() _supportDirectory;
  StreamSubscription<TdObject>? _subscription;
  String authorizationState = 'starting';
  String? error;
  String? activeChatId;
  final Map<String, TdObject> chats = <String, TdObject>{};
  final Map<String, List<TdObject>> messages = <String, List<TdObject>>{};
  int _sequence = 0;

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
    final keyName = 'tdlib-database-key-' + environment;
    var dbKey = await _keyStore.read(keyName);
    if (dbKey == null) {
      final random = Random.secure();
      dbKey = base64Encode(List<int>.generate(32, (_) => random.nextInt(256)));
      await _keyStore.write(keyName, dbKey);
    }
    final base = await _supportDirectory();
    final database = Directory(
        base + Platform.pathSeparator + 'tdlib-' + environment);
    final downloads = Directory(
        base + Platform.pathSeparator + 'files-' + environment);
    await database.create(recursive: true);
    await downloads.create(recursive: true);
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
      '@extra': 'mobile-' + (++_sequence).toString(),
    });
  }

  void submitAuthorization(String value, {String lastName = ''}) {
    final field = value.trim();
    if (field.isEmpty) throw const FormatException('Въведи стойност.');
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
    activeChatId = id;
    messages.putIfAbsent(id, () => <TdObject>[]);
    _requestHistory(id, 0);
    notifyListeners();
  }

  void _requestHistory(String id, int fromId) {
    transport.send(<String, dynamic>{
      '@type': 'getChatHistory',
      'chat_id': id,
      'from_message_id': fromId == 0 ? 0 : fromId.toString(),
      'offset': fromId == 0 ? 0 : 1,
      'limit': 40,
      'only_local': false,
      '@extra': 'history:' + id,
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

  void sendText(String text) {
    if (authorizationState != 'authorizationStateReady' ||
        activeChatId == null) {
      throw StateError('No active authorized chat');
    }
    final trimmed = text.trim();
    if (trimmed.isEmpty || trimmed.runes.length > 4096) {
      throw const FormatException('Съобщението трябва да е от 1 до 4096 знака.');
    }
    send('sendMessage', {
      'chat_id': activeChatId,
      'input_message_content': {
        '@type': 'inputMessageText',
        'text': {'@type': 'formattedText', 'text': trimmed, 'entities': []},
      },
    });
  }

  void clearError() {
    error = null;
    notifyListeners();
  }

  void logOut() => send('logOut');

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
        if (authorizationState == 'authorizationStateReady' &&
            next != 'authorizationStateReady') {
          chats.clear();
          messages.clear();
          activeChatId = null;
        }
        authorizationState = next;
        error = null;
        if (next == 'authorizationStateReady') loadChats();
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
      case 'updateChatLastMessage':
        final chat = chats[event['chat_id'].toString()];
        if (chat != null) {
          chat['last_message'] = event['last_message'];
          if (event['positions'] is List) chat['positions'] = event['positions'];
        }
      case 'updateChatReadInbox':
        final chat = chats[event['chat_id'].toString()];
        if (chat != null) chat['unread_count'] = event['unread_count'];
      case 'updateNewMessage':
        if (event['message'] is Map) {
          _rememberMessage(Map<String, dynamic>.from(event['message'] as Map));
        }
      case 'messages':
        final extra = event['@extra']?.toString() ?? '';
        if (extra.startsWith('history:') && event['messages'] is List) {
          for (final message in event['messages'] as List) {
            if (message is Map) {
              _rememberMessage(Map<String, dynamic>.from(message));
            }
          }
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
        messages[id]?.removeWhere((m) => deleted.contains(m['id'].toString()));
      case 'error':
        error = event['message']?.toString() ?? 'Telegram върна грешка.';
      case 'nativeError':
        error = 'Нативната TDLib спря неочаквано.';
    }
    notifyListeners();
  }

  Future<void> shutdown() async {
    await _subscription?.cancel();
    await transport.stop();
  }
}
