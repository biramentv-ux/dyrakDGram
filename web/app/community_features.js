// Original MIT-licensed implementation. Session-only UI privacy controls.
// No MTProto interception, no Telegram entitlement forgery, no third-party code.
(function (root) {
  "use strict";
  function characterCount(text) {
    if (typeof text !== "string") throw new TypeError("Text required");
    return Array.from(text).length;
  }
  function visibleTitle(title, streamer) {
    return streamer ? "Разговор (скрит)" : String(title ?? "");
  }
  function visibleMessage(text, streamer) {
    return streamer ? "Съобщението е скрито" : String(text ?? "");
  }
  function visibleChat(unread, unreadOnly) {
    if (!unreadOnly) return true;
    return typeof unread === "number" && Number.isFinite(unread) && unread > 0;
  }
  function isLong(text, limit = 4096) {
    return characterCount(text) > limit;
  }
  root.DyrakCommunityFeatures = Object.freeze({
    characterCount, visibleTitle, visibleMessage, visibleChat, isLong,
    modeDescription: "Локално скриване в интерфейса, не OS защита от запис на екрана."
  });
})(typeof window !== "undefined" ? window : globalThis);
