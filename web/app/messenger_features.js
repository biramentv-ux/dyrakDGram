// Official TDLib chat-list helpers. No entitlement forgery and no message bodies
// in notifications. Scheduling and payments stay in their own modules.
(function (root) {
  "use strict";
  const YEAR = 365 * 86400;
  function safeId(value) {
    return Number.isSafeInteger(value) && value > 0 && value <= Number.MAX_SAFE_INTEGER;
  }
  function chatList(mode, folderId) {
    if (mode === "archive") return { "@type": "chatListArchive" };
    if (mode === "folder") {
      if (!safeId(folderId) || folderId > 1000) throw new RangeError("Invalid folder");
      return { "@type": "chatListFolder", chat_folder_id: folderId };
    }
    return { "@type": "chatListMain" };
  }
  function position(chat, listType) {
    const rows = Array.isArray(chat?.positions) ? chat.positions : [];
    return rows.find((row) => row?.list?.["@type"] === listType) || null;
  }
  function isPinned(chat, listType) {
    return position(chat, listType)?.is_pinned === true;
  }
  function orderOf(chat, listType) {
    const raw = position(chat, listType)?.order;
    try { return BigInt(raw || 0); } catch { return 0n; }
  }
  function savedUserId(user) {
    const id = user?.id;
    if (!safeId(id)) throw new RangeError("Missing account id");
    return id;
  }
  function privateChatRequest(userId) {
    if (!safeId(userId)) throw new RangeError("Invalid user");
    return { "@type": "createPrivateChat", user_id: userId, force: false };
  }
  function pinRequest(chatId, list, pinned) {
    if (!safeId(chatId) || typeof pinned !== "boolean") throw new RangeError("Invalid pin");
    const chat_list = chatList(list.mode, list.folderId);
    return {
      "@type": "toggleChatIsPinned",
      chat_list,
      chat_id: chatId,
      is_pinned: pinned
    };
  }
  function unreadRequest(chatId, unread) {
    if (!safeId(chatId) || typeof unread !== "boolean") throw new RangeError("Invalid unread flag");
    return { "@type": "toggleChatIsMarkedAsUnread", chat_id: chatId, is_marked_as_unread: unread };
  }
  function muteSettings(mute) {
    if (typeof mute !== "boolean") throw new TypeError("Mute flag required");
    return {
      "@type": "chatNotificationSettings",
      use_default_mute_for: false,
      mute_for: mute ? YEAR : 0,
      use_default_sound: true,
      sound_id: 0,
      use_default_show_preview: true,
      show_preview: false,
      use_default_disable_pinned_message_notifications: true,
      disable_pinned_message_notifications: false,
      use_default_disable_mention_notifications: true,
      disable_mention_notifications: false
    };
  }
  function muteRequest(chatId, mute) {
    if (!safeId(chatId)) throw new RangeError("Invalid chat");
    return {
      "@type": "setChatNotificationSettings",
      chat_id: chatId,
      notification_settings: muteSettings(mute)
    };
  }
  function isMuted(chat) {
    const muteFor = chat?.notification_settings?.mute_for;
    return Number.isFinite(muteFor) && muteFor > 0;
  }
  function folderTabs(payload) {
    const rows = Array.isArray(payload) ? payload : [];
    const tabs = [];
    for (const row of rows) {
      const id = row?.id;
      if (!safeId(id) || id > 1000 || tabs.length >= 20) continue;
      const title = String(row.title ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 64);
      if (!title) continue;
      tabs.push({ id, title });
    }
    return tabs;
  }
  function notificationDecision(input) {
    const blocked = !input || input.enabled !== true || input.hidden !== true
      || input.streamer === true || input.secret === true
      || input.protectedContent === true || input.outgoing === true
      || input.active === true;
    if (blocked) return { show: false };
    return { show: true, title: "dyrakDGram", body: "Ново съобщение" };
  }
  function thumbnailSrc(message) {
    const content = message?.content;
    const data = content?.photo?.minithumbnail?.data
      || content?.video?.minithumbnail?.data
      || content?.animation?.minithumbnail?.data
      || content?.document?.minithumbnail?.data
      || null;
    if (typeof data !== "string" || data.length < 8 || data.length > 20000) return null;
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return null;
    return "data:image/jpeg;base64," + data;
  }
  function chatIdOk(value) {
    return Number.isSafeInteger(value) && value !== 0;
  }
  function threadOk(value) {
    return Number.isSafeInteger(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
  }
  function typingRequest(chatId, typing, threadId) {
    const thread = threadId || 0;
    if (!chatIdOk(chatId) || (typing !== true && typing !== false) || !threadOk(thread)) {
      throw new RangeError("Invalid typing");
    }
    return {
      "@type": "sendChatAction",
      chat_id: chatId,
      message_thread_id: thread,
      action: { "@type": typing ? "chatActionTyping" : "chatActionCancel" }
    };
  }
  function draftRequest(chatId, text, now, threadId) {
    const thread = threadId || 0;
    const clean = String(text ?? "");
    if (!chatIdOk(chatId) || !threadOk(thread) || !Number.isSafeInteger(now) || now < 0) {
      throw new RangeError("Invalid draft");
    }
    if ([...clean].length > 4096 || [...clean].some((ch) => {
      const code = ch.codePointAt(0);
      return (code < 32 && code !== 9 && code !== 10) || code === 127;
    })) throw new RangeError("Invalid draft text");
    const base = { "@type": "setChatDraftMessage", chat_id: chatId, message_thread_id: thread };
    if (!clean.trim()) return { ...base, draft_message: null };
    return {
      ...base,
      draft_message: {
        "@type": "draftMessage",
        date: now,
        input_message_text: {
          "@type": "inputMessageText",
          text: { "@type": "formattedText", text: clean, entities: [] }
        }
      }
    };
  }
  function listMoveRequest(chatId, archive) {
    if (!chatIdOk(chatId) || typeof archive !== "boolean") throw new RangeError("Invalid archive move");
    return {
      "@type": "addChatToList",
      chat_id: chatId,
      chat_list: { "@type": archive ? "chatListArchive" : "chatListMain" }
    };
  }
  function publicUsername(raw) {
    const name = String(raw ?? "").trim().replace(/^@/, "");
    if (!/^[A-Za-z][A-Za-z0-9_]{3,30}[A-Za-z0-9]$/.test(name)) throw new RangeError("Invalid username");
    return name;
  }
  function publicChatRequest(raw) {
    return { "@type": "searchPublicChat", username: publicUsername(raw) };
  }
  function forumTopicsRequest(chatId) {
    if (!chatIdOk(chatId)) throw new RangeError("Invalid chat");
    return {
      "@type": "getForumTopics",
      chat_id: chatId,
      query: "",
      offset_date: 0,
      offset_message_id: 0,
      offset_message_thread_id: 0,
      limit: 20
    };
  }
  function membershipRequest(chatId, join) {
    if (!chatIdOk(chatId) || typeof join !== "boolean") throw new RangeError("Invalid membership");
    return { "@type": join ? "joinChat" : "leaveChat", chat_id: chatId };
  }
  function isForum(chat) {
    return chat?.type?.["@type"] === "chatTypeSupergroup" && chat.type.is_forum === true;
  }
  function canJoin(chat) {
    const kind = chat?.type?.["@type"];
    return kind === "chatTypeSupergroup" || kind === "chatTypeBasicGroup";
  }
  function inArchive(chat) {
    return orderOf(chat, "chatListArchive") > 0n;
  }
  function topicRows(payload) {
    const rows = Array.isArray(payload?.topics) ? payload.topics : [];
    const topics = [];
    for (const row of rows) {
      const info = row?.info || row;
      const id = info?.message_thread_id;
      if (!threadOk(id) || id === 0 || topics.length >= 20) continue;
      const title = String(info?.name ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 80);
      if (!title) continue;
      topics.push({ id, title });
    }
    return topics;
  }
  function readMark(message, chat) {
    if (message?.is_outgoing !== true) return "";
    const state = message.sending_state?.["@type"];
    if (state === "messageSendingStatePending") return "pending";
    if (state === "messageSendingStateFailed") return "failed";
    try {
      const id = BigInt(message.id);
      const read = BigInt(chat?.last_read_outbox_message_id || 0);
      if (read > 0n && id <= read) return "read";
    } catch { return "sent"; }
    return "sent";
  }
  function actionLabel(action) {
    const kind = action?.["@type"];
    if (kind === "chatActionTyping") return "пише…";
    if (kind === "chatActionRecordingVoiceNote") return "записва глас…";
    if (kind === "chatActionUploadingPhoto" || kind === "chatActionUploadingVideo" || kind === "chatActionUploadingDocument") return "изпраща файл…";
    if (kind === "chatActionChoosingSticker") return "избира стикер…";
    return "";
  }
  function serverDraftText(chat) {
    const text = chat?.draft_message?.input_message_text?.text?.text;
    return typeof text === "string" ? text.slice(0, 4096) : "";
  }
  root.DyrakMessenger = Object.freeze({
    chatList, position, isPinned, orderOf, savedUserId, privateChatRequest,
    pinRequest, unreadRequest, muteSettings, muteRequest, isMuted, folderTabs,
    notificationDecision, thumbnailSrc, YEAR,
    typingRequest, draftRequest, listMoveRequest, publicUsername, publicChatRequest,
    forumTopicsRequest, membershipRequest, isForum, canJoin, inArchive, topicRows,
    readMark, actionLabel, serverDraftText
  });
})(typeof window !== "undefined" ? window : globalThis);
