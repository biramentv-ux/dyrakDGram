import 'td_transport.dart';

/// Consent-gated, process-memory-only copies of text already delivered by
/// TDLib. Never intercepts the network or resurrects unavailable messages.
/// Purged on opt-out, logout, account switch and process exit.
class GhostTextEntry {
  const GhostTextEntry({
    required this.chatId,
    required this.messageId,
    required this.text,
    required this.kind,
    required this.savedAt,
  });

  final String chatId;
  final String messageId;
  final String text;
  final String kind; // deleted | edited
  final DateTime savedAt;
}

class GhostJournal {
  GhostJournal({
    DateTime Function()? now,
    this.maxEntries = 200,
    this.retention = const Duration(hours: 24),
  }) : _now = now ?? DateTime.now {
    if (maxEntries < 1 || maxEntries > 1000 ||
        retention < const Duration(seconds: 1) ||
        retention > const Duration(days: 7)) {
      throw RangeError('Invalid bounded Ghost journal');
    }
  }

  final DateTime Function() _now;
  final int maxEntries;
  final Duration retention;
  final List<GhostTextEntry> _entries = [];
  void Function(GhostTextEntry)? onCapture;
  bool enabled = false;

  void setEnabled(bool value) {
    enabled = value;
    if (!enabled) clear();
    if (enabled) _prune();
  }

  void clear() => _entries.clear();

  void clearChat(String chatId) {
    _entries.removeWhere((entry) => entry.chatId == chatId);
  }

  void _prune() {
    final cutoff = _now().subtract(retention);
    _entries.removeWhere((entry) => !entry.savedAt.isAfter(cutoff));
    if (_entries.length > maxEntries) {
      _entries.removeRange(0, _entries.length - maxEntries);
    }
  }

  String? _plainText(TdObject msg, TdObject? chat) {
    if (msg['id'] == null || msg['chat_id'] == null ||
        msg['is_secret'] == true || msg['can_be_saved'] == false ||
        (msg['ttl'] is num && (msg['ttl'] as num) > 0) ||
        (msg['self_destruct_time'] is num &&
            (msg['self_destruct_time'] as num) > 0) ||
        chat?['has_protected_content'] == true ||
        (chat?['type'] is Map &&
            (chat?['type'] as Map)['@type'] == 'chatTypeSecret')) {
      return null;
    }
    final content = msg['content'];
    if (content is! Map || content['@type'] != 'messageText') return null;
    final formatted = content['text'];
    if (formatted is! Map || formatted['text'] is! String) return null;
    final text = formatted['text'] as String;
    if (text.trim().isEmpty || text.runes.length > 4096) return null;
    return text;
  }

  bool _capture(String kind, TdObject msg, TdObject? chat) {
    if (!enabled) return false;
    final text = _plainText(msg, chat);
    if (text == null) return false;
    final chatId = msg['chat_id'].toString();
    final messageId = msg['id'].toString();
    _prune();
    if (kind == 'deleted' &&
        _entries.any((entry) => entry.kind == kind &&
            entry.chatId == chatId && entry.messageId == messageId)) {
      return false;
    }
    final entry = GhostTextEntry(
      chatId: chatId, messageId: messageId,
      text: text, kind: kind, savedAt: _now());
    _entries.add(entry);
    _prune();
    onCapture?.call(entry);
    return true;
  }

  bool captureEdited(TdObject previous, TdObject? chat) =>
      _capture('edited', previous, chat);

  int captureDeleted(String chatId, Iterable<dynamic> ids,
      Iterable<TdObject> alreadyLoaded, TdObject? chat) {
    if (!enabled) return 0;
    final selected = ids.take(100).map((id) => id.toString()).toSet();
    var count = 0;
    for (final message in alreadyLoaded) {
      if (!selected.contains(message['id'].toString()) ||
          message['chat_id'].toString() != chatId) {
        continue;
      }
      if (_capture('deleted', message, chat)) count++;
    }
    return count;
  }

  List<GhostTextEntry> entriesForChat(String chatId) {
    _prune();
    return List<GhostTextEntry>.unmodifiable(
      _entries.where((entry) => entry.chatId == chatId).toList().reversed,
    );
  }

  int get size {
    _prune();
    return _entries.length;
  }
}
