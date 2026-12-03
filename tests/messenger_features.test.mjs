import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const root = {};
const path = join(dirname(fileURLToPath(import.meta.url)), "../web/app/messenger_features.js");
new Function("window", "globalThis", readFileSync(path, "utf8"))(root, root);
const api = root.DyrakMessenger;

test("chat lists stay on official TDLib list objects", () => {
  assert.deepEqual(api.chatList("main"), { "@type": "chatListMain" });
  assert.deepEqual(api.chatList("archive"), { "@type": "chatListArchive" });
  assert.deepEqual(api.chatList("folder", 4), { "@type": "chatListFolder", chat_folder_id: 4 });
  assert.throws(() => api.chatList("folder", 0), /folder/);
  assert.throws(() => api.chatList("folder", 1001), /folder/);
});

test("pin, mute and unread requests cannot carry extra privileges", () => {
  const pin = api.pinRequest(7, { mode: "main" }, true);
  assert.equal(pin.is_pinned, true);
  assert.equal(pin.chat_list["@type"], "chatListMain");
  assert.equal(Object.keys(api.muteRequest(7, true)).join(), "@type,chat_id,notification_settings");
  assert.equal(api.muteRequest(7, true).notification_settings.mute_for, api.YEAR);
  assert.equal(api.muteRequest(7, false).notification_settings.mute_for, 0);
  assert.equal(api.unreadRequest(7, true).is_marked_as_unread, true);
  assert.equal(api.privateChatRequest(9).force, false);
  assert.throws(() => api.pinRequest(0, { mode: "main" }, true), /pin/);
});

test("notifications never include message text or protected chats", () => {
  const base = { enabled: true, hidden: true, streamer: false, secret: false, protectedContent: false, outgoing: false, active: false };
  assert.equal(api.notificationDecision(base).show, true);
  assert.equal(api.notificationDecision(base).body, "Ново съобщение");
  assert.equal(api.notificationDecision({ ...base, hidden: false }).show, false);
  assert.equal(api.notificationDecision({ ...base, secret: true }).show, false);
  assert.equal(api.notificationDecision({ ...base, protectedContent: true }).show, false);
  assert.equal(api.notificationDecision({ ...base, streamer: true }).show, false);
  assert.equal(api.notificationDecision({ ...base, outgoing: true }).show, false);
});

test("minithumbnails are jpeg data URLs and reject junk", () => {
  const jpeg = "A".repeat(16);
  const message = { content: { "@type": "messagePhoto", photo: { minithumbnail: { data: jpeg } } } };
  assert.equal(api.thumbnailSrc(message), "data:image/jpeg;base64," + jpeg);
  assert.equal(api.thumbnailSrc({ content: { photo: { minithumbnail: { data: "not valid!!" } } } }), null);
  assert.equal(api.thumbnailSrc({ content: { text: { text: "secret" } } }), null);
});

test("folder tabs drop empty and oversized names", () => {
  assert.deepEqual(api.folderTabs([
    { id: 2, title: "Работа" },
    { id: 0, title: "bad" },
    { id: 3, title: "  " },
    { id: 4, title: "ok\u0000name" }
  ]), [{ id: 2, title: "Работа" }, { id: 4, title: "okname" }]);
});

test("typing, drafts, archive, public chats and topics stay narrow", () => {
  const now = 1_700_000_000;
  assert.equal(api.typingRequest(-100, true, 0).action["@type"], "chatActionTyping");
  assert.equal(api.typingRequest(5, false).action["@type"], "chatActionCancel");
  assert.equal(api.draftRequest(5, "  ", now).draft_message, null);
  const draft = api.draftRequest(5, "чернова", now, 9);
  assert.equal(draft.draft_message.input_message_text.text.entities.length, 0);
  assert.equal(draft.message_thread_id, 9);
  assert.equal(api.listMoveRequest(5, true).chat_list["@type"], "chatListArchive");
  assert.equal(api.publicChatRequest(" @telegram ").username, "telegram");
  assert.throws(() => api.publicChatRequest("ab"), /username/);
  assert.equal(api.forumTopicsRequest(-100).limit, 20);
  assert.equal(api.forumTopicsRequest(-100).query, "");
  assert.equal(api.membershipRequest(-100, false)["@type"], "leaveChat");
  assert.deepEqual(api.topicRows({ topics: [{ info: { message_thread_id: 3, name: "Новини" } }, { info: { message_thread_id: 0, name: "x" } }] }), [{ id: 3, title: "Новини" }]);
  assert.equal(api.actionLabel({ "@type": "chatActionTyping" }), "пише…");
  assert.equal(api.actionLabel({ "@type": "chatActionWatchingAnimations" }), "");
  assert.equal(api.readMark({ id: 8, is_outgoing: true }, { last_read_outbox_message_id: 8 }), "read");
  assert.equal(api.readMark({ id: 9, is_outgoing: true }, { last_read_outbox_message_id: 8 }), "sent");
  assert.equal(api.readMark({ id: 1, is_outgoing: false }, {}), "");
  assert.equal(api.isForum({ type: { "@type": "chatTypeSupergroup", is_forum: true } }), true);
  assert.equal(api.canJoin({ type: { "@type": "chatTypePrivate" } }), false);
});
