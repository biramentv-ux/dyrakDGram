// Original UI-only AyuGram/exDesktop-inspired helpers. Never modify TDLib
// messages, server entitlements, or a Telegram account's read state.
class CommunityFeatures {
  static int characterCount(String text) => text.runes.length;
  static String visibleTitle(String text, bool streamerMode) =>
      streamerMode ? 'Разговор (скрит)' : text;
  static String visibleMessage(String text, bool streamerMode) =>
      streamerMode ? 'Съобщението е скрито' : text;
  static bool visibleChat(Object? unread, bool unreadOnly) {
    if (!unreadOnly) return true;
    return unread is num && unread.isFinite && unread > 0;
  }
}
