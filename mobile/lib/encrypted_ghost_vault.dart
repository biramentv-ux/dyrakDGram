import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:crypto/crypto.dart' as hash;
import 'package:cryptography/cryptography.dart';

import 'ghost_journal.dart';

/// Explicitly unlocked per-user AES-256-GCM file vault, not a Telegram backup.
/// The passphrase and derived key stay in memory for this process only.
class EncryptedGhostVault {
  EncryptedGhostVault({DateTime Function()? now}) : _now = now ?? DateTime.now;

  final DateTime Function() _now;
  final AesGcm _cipher = AesGcm.with256bits();
  final Pbkdf2 _kdf = Pbkdf2(
    macAlgorithm: Hmac.sha256(),
    iterations: 310000,
    bits: 256,
  );
  static const int maxEntries = 500;
  static const Duration retention = Duration(days: 30);

  String? _account;
  File? _file;
  SecretKey? _key;
  List<int>? _salt;
  List<GhostTextEntry> _entries = [];
  Future<void> _queue = Future<void>.value();
  int _epoch = 0;

  bool get unlocked => _key != null;
  int get size => unlocked ? _entries.length : 0;
  String? get filePath => _file?.path;

  static String _filename(String account) {
    final digest = hash.sha256.convert(utf8.encode(account)).toString();
    return 'ghost-vault-${digest.substring(0, 32)}.json';
  }

  Future<void> unlock({
    required String accountId,
    required String passphrase,
    required String directory,
  }) async {
    if (unlocked) throw StateError('Lock current archive first');
    if (!RegExp(r'^[1-9][0-9]{0,18}$').hasMatch(accountId) ||
        passphrase.length < 12 || passphrase.length > 1024) {
      throw ArgumentError('Valid account and a 12+ character passphrase required');
    }
    final root = Directory('$directory${Platform.pathSeparator}ghost-vaults');
    await root.create(recursive: true);
    final file = File('${root.path}${Platform.pathSeparator}${_filename(accountId)}');
    Map<String, dynamic>? existing;
    if (await file.exists()) {
      if (await file.length() > 8 * 1024 * 1024) {
        throw const FormatException('Encrypted archive is too large');
      }
      existing = Map<String, dynamic>.from(jsonDecode(await file.readAsString()) as Map);
      if (existing['v'] != 1) throw const FormatException('Invalid vault version');
    }

    final salt = existing != null
        ? base64Decode(existing['salt'] as String)
        : _random(16);
    if (salt.length != 16) throw const FormatException('Invalid vault salt');
    final derived = await _kdf.deriveKey(
      secretKey: SecretKey(utf8.encode(passphrase)),
      nonce: salt,
    );
    List<GhostTextEntry> entries = [];
    if (existing != null) {
      final iv = base64Decode(existing['iv'] as String);
      if (iv.length != 12) throw const FormatException('Invalid vault nonce');
      final box = SecretBox(
        base64Decode(existing['ciphertext'] as String),
        nonce: iv,
        mac: Mac(base64Decode(existing['mac'] as String)),
      );
      final plain = await _cipher.decrypt(
        box,
        secretKey: derived,
        aad: utf8.encode('dyrakdgram:vault:1:$accountId'),
      );
      final payload = Map<String, dynamic>.from(jsonDecode(utf8.decode(plain)) as Map);
      if (payload['v'] != 1 || payload['records'] is! List ||
          (payload['records'] as List).length > maxEntries) {
        throw const FormatException('Invalid vault contents');
      }
      entries = (payload['records'] as List).map((item) {
        final record = Map<String, dynamic>.from(item as Map);
        final text = record['text'];
        final kind = record['kind'];
        final stamp = record['savedAt'];
        if (text is! String || text.runes.length > 4096 ||
            (kind != 'deleted' && kind != 'edited') ||
            record['chatId'] is! String ||
            record['messageId'] is! String || stamp is! int) {
          throw const FormatException('Invalid vault entry');
        }
        return GhostTextEntry(
          chatId: record['chatId'] as String,
          messageId: record['messageId'] as String,
          text: text,
          kind: kind as String,
          savedAt: DateTime.fromMillisecondsSinceEpoch(stamp, isUtc: true),
        );
      }).toList();
    }
    _epoch++;
    _account = accountId;
    _file = file;
    _key = derived;
    _salt = salt;
    _entries = _prune(entries);
    if (existing == null || _entries.length != entries.length) {
      await _persist();
    }
  }

  static List<int> _random(int count) {
    final rng = Random.secure();
    return List<int>.generate(count, (_) => rng.nextInt(256));
  }

  List<GhostTextEntry> _prune(List<GhostTextEntry> input) {
    final cutoff = _now().subtract(retention);
    final current = input.where((r) => r.savedAt.isAfter(cutoff)).toList();
    return current.length > maxEntries
        ? current.sublist(current.length - maxEntries)
        : current;
  }

  Future<void> _persist() async {
    final key = _key;
    final file = _file;
    final account = _account;
    final salt = _salt;
    if (key == null || file == null || account == null || salt == null) {
      throw StateError('Encrypted archive is locked');
    }
    final records = _entries.map((entry) => <String, dynamic>{
      'chatId': entry.chatId,
      'messageId': entry.messageId,
      'text': entry.text,
      'kind': entry.kind,
      'savedAt': entry.savedAt.millisecondsSinceEpoch,
    }).toList();
    final box = await _cipher.encrypt(
      utf8.encode(jsonEncode({'v': 1, 'records': records})),
      secretKey: key,
      nonce: _random(12),
      aad: utf8.encode('dyrakdgram:vault:1:$account'),
    );
    final encoded = jsonEncode({
      'v': 1,
      'salt': base64Encode(salt),
      'iv': base64Encode(box.nonce),
      'mac': base64Encode(box.mac.bytes),
      'ciphertext': base64Encode(box.cipherText),
    });
    final tmp = File('${file.path}.tmp');
    await tmp.writeAsString(encoded, flush: true);
    await tmp.rename(file.path);
  }

  Future<void> _perform(Future<void> Function() work) {
    final epoch = _epoch;
    final pending = _queue.catchError((Object _) {}).then((_) async {
      if (!unlocked || epoch != _epoch) throw StateError('Archive locked');
      await work();
    });
    _queue = pending.catchError((Object _) {});
    return pending;
  }

  Future<void> append(GhostTextEntry entry) => _perform(() async {
    if (entry.text.runes.length > 4096 ||
        (entry.kind != 'deleted' && entry.kind != 'edited')) {
      return;
    }
    if (entry.kind == 'deleted' && _entries.any((r) =>
        r.kind == 'deleted' && r.chatId == entry.chatId &&
        r.messageId == entry.messageId)) {
      return;
    }
    _entries = _prune([..._entries, entry]);
    if (_entries.length > maxEntries) {
      _entries.removeRange(0, _entries.length - maxEntries);
    }
    await _persist();
  });

  Future<void> clearChat(String chatId) => _perform(() async {
    _entries.removeWhere((r) => r.chatId == chatId);
    await _persist();
  });

  Future<void> clear() => _perform(() async {
    _entries.clear();
    await _persist();
  });

  List<GhostTextEntry> entriesForChat(String chatId) => unlocked
      ? List<GhostTextEntry>.unmodifiable(
          _entries.where((r) => r.chatId == chatId).toList().reversed)
      : const <GhostTextEntry>[];

  void lock() {
    _epoch++;
    _key = null;
    _file = null;
    _account = null;
    _salt = null;
    _entries = [];
  }
}
