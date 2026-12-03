import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

class Node {
  constructor(id = "") {
    this.id = id;
    this.hidden = false;
    this.value = "";
    this.textContent = "";
    this.disabled = false;
    this.children = [];
    this.listeners = new Map();
    this.classList = { add() {}, remove() {} };
    this.drawCount=0;
  }
  getContext(kind) {
    if(kind!=="2d")return null;
    return {set fillStyle(_value){},fillRect:()=>{this.drawCount++;}};
  }
  addEventListener(name, callback) {
    this.listeners.set(name, callback);
  }
  setAttribute(name,value) {
    this[name] = String(value);
  }
  focus() { this.focused = true; }
  replaceChildren(...nodes) {
    this.children = [...nodes];
  }
  append(...nodes) {
    this.children.push(...nodes);
  }
  click() {
    const callback = this.listeners.get("click");
    if (callback) return callback({ preventDefault() {} });
  }
  submit() {
    const callback = this.listeners.get("submit");
    if (callback) return callback({ preventDefault() {} });
  }
}

function client(initialProfiles = null, initialTemplates = [], confirmation = true, initialPython = [], promptText = "Отредактиран текст") {
  const profileList = initialProfiles || [{ id: "primary", label: "Основен профил" }];
  const installedPlugins = new Map();
  for (const template of initialTemplates) {
    if (!installedPlugins.has(template.plugin_id)) {
      installedPlugins.set(template.plugin_id, {
        id: template.plugin_id,
        name: template.plugin_name,
        enabled: true
      });
    }
  }
  const quarantined=[];
  const pythonPlugins=initialPython.map(item=>({...item}));
  let selectedProfile = "primary";
  let launchedProfile = "primary";
  let profileCounter = 0;
  let relaunches = 0;
  const elements = new Map();
  const handlers = new Map();
  const calls = [];
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, new Node(id));
    return elements.get(id);
  };
  const sandbox = {
    window: {
      // Match the offline locale engine's parameter interpolation without DOM APIs.
      DyrakI18n: { t: (value, values) => String(value).replace(
        /\{([a-zA-Z][a-zA-Z0-9_]*)\}/g,
        (whole, key) => values && Object.hasOwn(values, key) ? String(values[key]) : whole
      ) },
      __TAURI__: {
        tauri: {
          invoke: async (method, args) => {
            calls.push({ method, args });
            if (method === "telegram_status") return "ready";
            if (method === "telegram_template_extensions") return {
              templates: initialTemplates.filter((entry) => installedPlugins.get(entry.plugin_id)?.enabled !== false),
              plugins: [...installedPlugins.values()]
            };
            if (method === "telegram_set_template_extension_enabled") {
              const plugin = installedPlugins.get(args.pluginId);
              if (!plugin) throw Error("Unknown plugin");
              plugin.enabled = args.enabled === true;
              return undefined;
            }
            if (method === "telegram_import_template_extension") return undefined;
            if (method === "telegram_python_plugin_list") return pythonPlugins.map(x=>({...x}));
            if (method === "telegram_python_plugin_import") return undefined;
            if (method === "telegram_python_plugin_grant") {
              const target=pythonPlugins.find(x=>x.sha256===args.sha256);
              if(!target)throw Error("Unknown Python plugin");
              target.enabled=args.enabled===true;
              return pythonPlugins.map(x=>({...x}));
            }
            if (method === "telegram_python_plugin_run") {
              const target=pythonPlugins.find(x=>x.sha256===args.sha256);
              if(!target?.enabled)throw Error("Permission revoked");
              return {sha256:target.sha256,text:String(args.text).trim().toUpperCase()};
            }
            if (method === "telegram_python_plugin_remove") {
              const index=pythonPlugins.findIndex(x=>x.sha256===args.sha256);
              if(index<0)throw Error("Unknown Python plugin");
              pythonPlugins.splice(index,1);
              return pythonPlugins.map(x=>({...x}));
            }
            if (method === "telegram_foreign_plugin_list") return quarantined.map(x=>({...x}));
            if (method === "telegram_foreign_plugin_import") return undefined;
            if (method === "telegram_foreign_plugin_remove") {
              const index=quarantined.findIndex(x=>x.sha256===args.sha256);
              if(index<0)throw Error("Unknown package");
              quarantined.splice(index,1);
              return quarantined.map(x=>({...x}));
            }
            if (method === "telegram_profile_list") return {
              profiles: profileList,
              selected_id: selectedProfile,
              launched_id: launchedProfile,
              restart_required: selectedProfile !== launchedProfile
            };
            if (method === "telegram_profile_create") {
              profileCounter++;
              const profile = {id: String(profileCounter).padStart(32, "0"), label: args.label};
              profileList.push(profile);
              return profile;
            }
            if (method === "telegram_profile_select") {
              if (!profileList.some((profile) => profile.id === args.profileId)) {
                throw Error("Unknown profile");
              }
              selectedProfile = args.profileId;
              return { selected_id: selectedProfile, restart_required: selectedProfile !== launchedProfile };
            }
            return undefined;
          }
        },
        event: {
          listen: async (name, fn) => { handlers.set(name, fn); }
        },
        process: {
          relaunch: async () => { relaunches++; }
        }
      }
    },
    document: {
      getElementById: get,
      createElement: () => new Node(),
    },
    setTimeout: () => 1,
    clearTimeout: () => {},
    confirm: () => confirmation,
    prompt: () => promptText,
    console,
    Date,
    Map,
    TextEncoder,
    URL,
  };
  const labCode = readFileSync(new URL("./stars_lab.js", import.meta.url), "utf8");
  runInNewContext(labCode, sandbox, { filename: "stars_lab.js" });
  runInNewContext(readFileSync(new URL("./community_features.js", import.meta.url), "utf8"), sandbox, {filename:"community_features.js"});
  runInNewContext(readFileSync(new URL("./ghost_journal.js", import.meta.url), "utf8"), sandbox, {filename:"ghost_journal.js"});
  runInNewContext(readFileSync(new URL("./message_schedule.js", import.meta.url), "utf8"), sandbox, {filename:"message_schedule.js"});
  runInNewContext(readFileSync(new URL("./messenger_features.js", import.meta.url), "utf8"), sandbox, {filename:"messenger_features.js"});
  runInNewContext(readFileSync(new URL("./sensitive_text_guard.js", import.meta.url), "utf8"), sandbox, {filename:"sensitive_text_guard.js"});
  runInNewContext(readFileSync(new URL("./spotify_links.js", import.meta.url), "utf8"), sandbox, {filename:"spotify_links.js"});
  sandbox.window.qrcode=()=>({
    addData(){},make(){},getModuleCount(){return 21;},isDark(row,col){return row===col;}
  });
  runInNewContext(readFileSync(new URL("./qr_login.js",import.meta.url),"utf8"),sandbox,
    {filename:"qr_login.js"});
  const code = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  runInNewContext(code, sandbox, { filename: "app.js" });
  const emit = (payload) => handlers.get("telegram:event")({ payload });
  const sends = (method) => calls
    .filter((call) => call.method === "telegram_send" && call.args.request["@type"] === method)
    .map((call) => call.args.request);
  return { get, calls, handlers, emit, sends, quarantine: quarantined, pythonPlugins, relaunchCount: () => relaunches };
}

test("TDLib login and chat messages are forwarded via real native IPC", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(app.sends("getAuthorizationState").length, 1);

  app.emit({ "@type": "updateAuthorizationState", authorization_state: { "@type": "authorizationStateWaitTdlibParameters" } });
  assert.equal(app.get("setup").hidden, false);

  app.get("api-id").value = "12345";
  app.get("api-hash").value = "a".repeat(32);
  app.get("database-passphrase").value = "test-password-12-characters";
  app.get("test-dc").checked = true;
  await app.get("setup").submit();
  const config = app.calls.find((call) => call.method === "telegram_configure");
  assert.equal(config.args.apiId, 12345);
  assert.equal(config.args.apiHash, "a".repeat(32));
  assert.equal(config.args.databasePassphrase, "test-password-12-characters");
  assert.equal(config.args.useTestDc, true);
  assert.equal(app.get("api-hash").value, "");
  assert.equal(app.get("database-passphrase").value, "");

  app.emit({ "@type": "updateAuthorizationState", authorization_state: { "@type": "authorizationStateWaitPhoneNumber" } });
  assert.equal(app.get("login").hidden, false);
  app.get("auth-value").value = "+359881234567";
  await app.get("login").submit();
  assert.equal(app.sends("setAuthenticationPhoneNumber")[0].phone_number, "+359881234567");

  app.emit({ "@type": "updateAuthorizationState", authorization_state: { "@type": "authorizationStateWaitCode" } });
  app.get("auth-value").value = "12345";
  await app.get("login").submit();
  assert.equal(app.sends("checkAuthenticationCode")[0].code, "12345");

  app.emit({ "@type": "updateAuthorizationState", authorization_state: { "@type": "authorizationStateReady" } });
  assert.equal(app.get("messenger").hidden, false);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(app.sends("loadChats").length >= 1, true);

  app.emit({ "@type": "chats", chat_ids: [321] });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(app.sends("getChat")[0].chat_id, 321);

  app.emit({
    "@type": "chat", id: 321, title: "Тестов разговор",
    last_message: { content: { "@type": "messageText", text: { text: "Здравей" } } },
    positions: [{ order: 1, list: { "@type": "chatListMain" } }]
  });
  assert.equal(app.get("chats").children.length, 1);
  app.get("chats").children[0].click();
  assert.equal(app.sends("getChatHistory")[0].chat_id, 321);

  const scriptPayload = "<img src=x onerror=alert(1)>";
  app.emit({
    "@type": "messages", "@extra": "history:321:0",
    messages: [{ id: 1, chat_id: 321, date: 100, is_outgoing: false, content: {
      "@type": "messageText", text: { text: scriptPayload }
    } }]
  });
  const bubble = app.get("messages").children[0];
  assert.equal(bubble.children[0].textContent, scriptPayload);

  app.get("message").value = "Тестово съобщение";
  await app.get("compose").submit();
  assert.equal(app.sends("sendMessage")[0].chat_id, 321);
  assert.equal(app.sends("sendMessage")[0].input_message_content.text.text, "Тестово съобщение");
});

test("Telegram error remains visible as a user notification", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  app.emit({ "@type": "error", code: 400, message: "PHONE_NUMBER_INVALID" });
  assert.match(app.get("notice").textContent, /PHONE_NUMBER_INVALID/);
});


test("registration and chat list search use real IPC without fake data", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  app.emit({ "@type": "updateAuthorizationState", authorization_state: { "@type": "authorizationStateWaitRegistration" } });
  assert.equal(app.get("register").hidden, false);
  app.get("first-name").value = "Иван";
  app.get("last-name").value = "Петров";
  await app.get("register").submit();
  assert.equal(app.sends("registerUser")[0].first_name, "Иван");
  assert.equal(app.sends("registerUser")[0].last_name, "Петров");
  app.emit({ "@type": "chat", id: 1, title: "Кодиране", positions: [{ order: "90", list: { "@type": "chatListMain" } }] });
  app.emit({ "@type": "chat", id: 2, title: "Приятели", positions: [{ order: "91", list: { "@type": "chatListMain" } }] });
  assert.equal(app.get("chats").children.length, 2);
  app.get("chat-search").value = "коди";
  app.get("chat-search").listeners.get("input")();
  assert.equal(app.get("chats").children.length, 1);
  assert.equal(app.get("chats").children[0].children[0].children[0].textContent, "Кодиране");
});

test("history requests correlate to their own chat and load older pages", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  app.emit({ "@type": "chat", id: 3, title: "Първи чат", positions: [{ order: 2, list: { "@type": "chatListMain" } }] });
  app.emit({ "@type": "chat", id: 4, title: "Втори чат", positions: [{ order: 1, list: { "@type": "chatListMain" } }] });
  app.get("chats").children[0].click();
  assert.equal(app.sends("getChatHistory")[0].chat_id, 3);
  app.get("chats").children[1].click();
  assert.equal(app.sends("getChatHistory")[1].chat_id, 4);
  app.emit({ "@type": "messages", "@extra": "history:3:0",
    messages: [{ id: 31, chat_id: 3, date: 10, content: { "@type": "messageText", text: { text: "не е тук" } } }] });
  assert.equal(app.get("messages").children.length, 0, "late response must not leak chat 3 into chat 4");
  app.emit({ "@type": "messages", "@extra": "history:4:0",
    messages: [{ id: 41, chat_id: 4, date: 11, content: { "@type": "messageText", text: { text: "правилен" } } }] });
  assert.equal(app.get("messages").children[0].children[0].textContent, "правилен");
  assert.equal(app.get("older").hidden, false);
  app.get("older").click();
  const historyCall = app.sends("getChatHistory").at(-1);
  assert.equal(historyCall.chat_id, 4);
  assert.equal(historyCall.from_message_id, 41);
  assert.equal(historyCall.offset, 1);
  app.emit({ "@type": "messages", "@extra": "history:4:41", messages: [] });
  assert.equal(app.get("older").hidden, true);
});

test("downloads a real TDLib file and displays its local location", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  app.emit({ "@type": "chat", id: 7, title: "Файлове", positions: [{ order: 1, list: { "@type": "chatListMain" } }] });
  app.get("chats").children[0].click();
  app.emit({ "@type": "messages", "@extra": "history:7:0", messages: [{
    id: 70, chat_id: 7, date: 100, is_outgoing: false,
    content: { "@type": "messageDocument", document: { document: { id: 733, local: { is_downloading_completed: false } } } }
  }] });
  const downloadButton = app.get("messages").children[0].children[3];
  assert.equal(downloadButton.textContent, "Изтегли файла");
  downloadButton.click();
  assert.equal(app.sends("downloadFile")[0].file_id, 733);
  app.emit({ "@type": "updateFile", file: { id: 733, local: { is_downloading_completed: true, path: "/safe/test/document.pdf" } } });
  assert.match(app.get("messages").children[0].children[3].textContent, /document.pdf/);
});


test("read acknowledgement opt-out and isolated in-memory drafts", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  app.get("disable-read-receipts").checked = true;
  app.emit({ "@type": "chat", id: 10, title: "Алфа", positions: [{order: 10,list:{"@type":"chatListMain"}}] });
  app.emit({ "@type": "chat", id: 20, title: "Бета", positions: [{order: 9,list:{"@type":"chatListMain"}}] });
  app.get("chats").children[0].click();
  app.emit({ "@type": "messages", "@extra": "history:10:0",
    messages: [{ id: 100, chat_id: 10, date: 100, is_outgoing: false,
      content: {"@type":"messageText",text:{text:"непрочетено"}} }] });
  assert.equal(app.sends("viewMessages").length, 0);
  app.get("message").value = "чернова в алфа";
  app.get("message").listeners.get("input")();
  app.get("chats").children[1].click();
  assert.equal(app.get("message").value, "");
  app.get("message").value = "чернова в бета";
  app.get("message").listeners.get("input")();
  app.get("chats").children[0].click();
  assert.equal(app.get("message").value, "чернова в алфа");
  app.get("disable-read-receipts").checked = false;
  app.emit({ "@type": "updateNewMessage", message: { id: 101, chat_id: 10, date: 101,
    is_outgoing: false, content: {"@type":"messageText",text:{text:"ново"}} } });
  assert.equal(app.sends("viewMessages").length > 0, true);
});


test('attachment picker uses the selected chat identifier', async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  app.emit({ '@type':'chat', id:7, title:'Documents', positions:[{order:10,list:{'@type':'chatListMain'}}] });
  app.get('chats').children[0].click();
  await app.get('attach').click();
  const invoked = app.calls.find((call) => call.method === 'telegram_pick_attachment');
  assert.equal(invoked.args.chatId, 7);
  assert.equal(invoked.args.kind, 'document');
  assert.equal(Object.prototype.hasOwnProperty.call(invoked.args,'path'), false);
});


test("Telegram server-side message search is correlated to the active chat", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  app.emit({ "@type": "chat", id: 12, title: "Група", positions: [{ order: 2, list: { "@type": "chatListMain" } }] });
  app.emit({ "@type": "chat", id: 13, title: "Друга", positions: [{ order: 1, list: { "@type": "chatListMain" } }] });
  app.get("chats").children[0].click();
  app.get("search-query").value = "спешно";
  await app.get("message-search").submit();
  const first = app.sends("searchChatMessages")[0];
  assert.equal(first.chat_id, 12);
  assert.equal(first.query, "спешно");
  const marker = first["@extra"];
  app.get("chats").children[1].click();
  app.emit({ "@type": "foundChatMessages", "@extra": marker, messages: [{
    id: 123, chat_id: 12, date: 100, content: { "@type": "messageText", text: { text: "спешно" } }
  }] });
  assert.equal(app.get("search-results").children.length, 0, "stale response must be ignored after a chat switch");
  app.get("search-query").value = "важно";
  await app.get("message-search").submit();
  const current = app.sends("searchChatMessages").at(-1);
  app.emit({ "@type": "foundChatMessages", "@extra": current["@extra"], messages: [{
    id: 131, chat_id: 13, date: 100, content: { "@type": "messageText", text: { text: "<svg onload=alert(1)>" } }
  }] });
  assert.equal(app.get("search-results").children.length, 1);
  assert.equal(app.get("search-results").children[0].textContent, "<svg onload=alert(1)>");
  app.get("search-results").children[0].click();
  assert.equal(app.get("messages").children[0].children[0].textContent, "<svg onload=alert(1)>");
});

test("replies, edits and deletes are forwarded to real TDLib methods", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  app.emit({ "@type": "chat", id: 25, title: "Съобщения", positions: [{ order: 4, list: { "@type": "chatListMain" } }] });
  app.get("chats").children[0].click();
  app.emit({ "@type": "messages", "@extra": "history:25:0", messages: [
    { id: 61, chat_id: 25, is_outgoing: true, date: 100, content: { "@type": "messageText", text: { text: "оригинално" } } }
  ] });
  const actions = app.get("messages").children[0].children[2];
  assert.equal(actions.children.length, 8);
  actions.children[0].click();
  assert.equal(app.get("reply-preview").hidden, false);
  app.get("message").value = "отговор";
  await app.get("compose").submit();
  const message = app.sends("sendMessage").at(-1);
  assert.equal(message.reply_to.message_id, 61);
  assert.equal(message.reply_to["@type"], "inputMessageReplyToMessage");
  assert.equal(app.get("reply-preview").hidden, true);

  actions.children[1].click();
  const edit = app.sends("editMessageText")[0];
  assert.equal(edit.chat_id, 25);
  assert.equal(edit.message_id, 61);
  assert.equal(edit.input_message_content.text.text, "Отредактиран текст");

  actions.children[2].click();
  const deletion = app.sends("deleteMessages")[0];
  assert.equal(deletion.chat_id, 25);
  assert.equal(deletion.message_ids.length, 1);
  assert.equal(deletion.message_ids[0], 61);
  assert.equal(deletion.revoke, true);
});


test("production Telegram setup leaves test DC disabled by default", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  app.get("api-id").value = "23456";
  app.get("api-hash").value = "b".repeat(32);
  app.get("database-passphrase").value = "a-long-and-unique-passphrase";
  await app.get("setup").submit();
  const config = app.calls.find((call) => call.method === "telegram_configure");
  assert.equal(config.args.useTestDc, false);
});


test("reactions send official user TDLib methods and reflect server interaction updates", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  app.emit({"@type":"chat",id:31,title:"Реакции",positions:[{order:5,list:{"@type":"chatListMain"}}]});
  app.get("chats").children[0].click();
  app.emit({"@type":"messages","@extra":"history:31:0",messages:[{
    id:102,chat_id:31,date:123,is_outgoing:false,
    content:{"@type":"messageText",text:{text:"Тест"}}
  }]});
  let actions = app.get("messages").children[0].children[2];
  // Incoming message: reply, forward, then four emoji reactions.
  assert.equal(actions.children.length,6);
  actions.children[2].click();
  const request = app.sends("addMessageReaction")[0];
  assert.equal(request.chat_id,31);
  assert.equal(request.message_id,102);
  assert.equal(request.reaction_type["@type"],"reactionTypeEmoji");
  assert.equal(request.reaction_type.emoji,"👍");
  assert.equal(request.update_recent_reactions,true);
  app.emit({"@type":"updateMessageInteractionInfo",chat_id:31,message_id:102,
    interaction_info:{reactions:{reactions:[{type:{"@type":"reactionTypeEmoji",emoji:"👍"},is_chosen:true,total_count:3}]}}
  });
  actions = app.get("messages").children[0].children[2];
  assert.equal(actions.children[2].textContent,"👍 3");
  actions.children[2].click();
  const remove = app.sends("removeMessageReaction")[0];
  assert.equal(remove.reaction_type.emoji,"👍");
  assert.equal(remove.chat_id,31);
});

test("forwarding only targets a known loaded chat and never chooses an arbitrary ID", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  app.emit({"@type":"chat",id:41,title:"Източник",positions:[{order:4,list:{"@type":"chatListMain"}}]});
  app.emit({"@type":"chat",id:42,title:"Получател",positions:[{order:3,list:{"@type":"chatListMain"}}]});
  app.get("chats").children[0].click();
  app.emit({"@type":"messages","@extra":"history:41:0",messages:[{
    id:91,chat_id:41,date:123,is_outgoing:false,
    content:{"@type":"messageText",text:{text:"Препрати ме"}}
  }]});
  app.get("messages").children[0].children[2].children[1].click();
  assert.equal(app.get("forward-panel").hidden,false);
  assert.equal(app.get("forward-target").children.length,2);
  app.get("forward-target").value = "987654";
  await app.get("forward-confirm").click();
  assert.equal(app.sends("forwardMessages").length,0,"arbitrary receiver IDs are rejected");
  app.get("forward-target").value = "42";
  await app.get("forward-confirm").click();
  const forwarded = app.sends("forwardMessages")[0];
  assert.equal(forwarded.chat_id,42);
  assert.equal(forwarded.from_chat_id,41);
  assert.equal(forwarded.message_ids[0],91);
  assert.equal(forwarded.send_copy,false);
  assert.equal(forwarded.remove_caption,false);
  assert.equal(app.get("forward-panel").hidden,true);
});

test("OS-owned attachment selection covers image, video, audio and GIF without renderer paths", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  app.emit({"@type":"chat",id:83,title:"Медия",positions:[{order:1,list:{"@type":"chatListMain"}}]});
  app.get("chats").children[0].click();
  for (const kind of ["photo","video","audio","animation","document"]) {
    app.get("attachment-kind").value = kind;
    await app.get("attach").click();
    const call = app.calls.filter((entry) => entry.method === "telegram_pick_attachment").at(-1);
    assert.equal(call.args.kind,kind);
    assert.equal(call.args.chatId,83);
    assert.equal("path" in call.args,false);
  }
});

test("logout clears forwarding selection and does not retain old account messages", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  app.emit({"@type":"updateAuthorizationState",authorization_state:{"@type":"authorizationStateReady"}});
  app.emit({"@type":"chat",id:1,title:"Чат",positions:[{order:5,list:{"@type":"chatListMain"}}]});
  app.get("chats").children[0].click();
  app.emit({"@type":"messages","@extra":"history:1:0",messages:[{
    id:23,chat_id:1,date:10,is_outgoing:false,
    content:{"@type":"messageText",text:{text:"Секретен тест"}}
  }]});
  app.get("messages").children[0].children[2].children[1].click();
  assert.equal(app.get("forward-panel").hidden,false);
  app.emit({"@type":"updateAuthorizationState",authorization_state:{"@type":"authorizationStateWaitPhoneNumber"}});
  assert.equal(app.get("forward-panel").hidden,true);
  assert.equal(app.get("messages").children.length,0);
  assert.equal(app.get("chats").children.length,0);
});

test("forwardMessages response does not corrupt active history pagination", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  app.emit({"@type":"chat",id:51,title:"Основен",positions:[{order:2,list:{"@type":"chatListMain"}}]});
  app.emit({"@type":"chat",id:52,title:"Цел",positions:[{order:1,list:{"@type":"chatListMain"}}]});
  app.get("chats").children[0].click();
  app.emit({"@type":"messages","@extra":"history:51:0",messages:[{
    id:20,chat_id:51,date:100,content:{"@type":"messageText",text:{text:"История"}}
  }]});
  app.emit({"@type":"messages","@extra":"forward:51:20",messages:[{
    id:500,chat_id:52,date:100,content:{"@type":"messageText",text:{text:"Препратено"}}
  }]});
  app.get("older").click();
  const page = app.sends("getChatHistory").at(-1);
  assert.equal(page.chat_id,51);
  assert.equal(page.from_message_id,20);
  assert.equal(app.get("messages").children[0].children[0].textContent,"История");
});

test("explicit TDLib server chat search finds known conversations beyond first page", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  app.emit({"@type":"chat",id:1,title:"Моят локален чат",positions:[{order:8,list:{"@type":"chatListMain"}}]});
  app.get("chat-search").value = "сек";
  app.get("chat-search").listeners.get("input")();
  await app.get("chat-search-server").click();
  const query = app.sends("searchChatsOnServer")[0];
  assert.equal(query.query,"сек");
  assert.equal(query.limit,50);
  app.emit({"@type":"chats","@extra":query["@extra"],chat_ids:[9]});
  assert.equal(app.sends("getChat").at(-1).chat_id,9);
  app.emit({"@type":"chat",id:9,title:"Секретна група",positions:[]});
  assert.equal(app.get("chats").children.length,1);
  assert.equal(app.get("chats").children[0].children[0].children[0].textContent,"Секретна група");
  app.get("chats").children[0].click();
  assert.equal(app.sends("getChatHistory").at(-1).chat_id,9);
  assert.match(app.get("known-chat-hint").textContent,/1/);
});

test("stale server-side chat search replies cannot affect a newer query", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  app.get("chat-search").value = "стар";
  app.get("chat-search").listeners.get("input")();
  await app.get("chat-search-server").click();
  const first = app.sends("searchChatsOnServer")[0];
  app.get("chat-search").value = "нов";
  app.get("chat-search").listeners.get("input")();
  assert.equal(app.get("known-chat-hint").textContent,"");
  app.emit({"@type":"chats","@extra":first["@extra"],chat_ids:[123]});
  assert.equal(app.sends("getChat").filter(x=>x.chat_id===123).length,0);
  assert.equal(app.get("chats").children.length,0);
  await app.get("chat-search-server").click();
  const second = app.sends("searchChatsOnServer").at(-1);
  app.emit({"@type":"chats","@extra":second["@extra"],chat_ids:[]});
  assert.match(app.get("known-chat-hint").textContent,/Няма/);
});


test("separate Telegram profile creation keeps old account chat state out of the switched UI", async () => {
  const app = client(null, [{
    plugin_id:"old-account-templates",plugin_name:"Стар профил",template_id:"private-draft",
    label:"Чернова",text:"Лични данни от предишен акаунт"
  }]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(app.get("profile-picker").value, "primary");
  assert.equal(app.get("template-choice").children.length, 1);
  app.emit({"@type":"updateAuthorizationState",
    authorization_state:{"@type":"authorizationStateReady"}});
  app.emit({"@type":"chat",id:77,title:"Old Account",
    positions:[{order:10,list:{"@type":"chatListMain"}}]});
  app.get("chats").children[0].click();
  app.emit({"@type":"messages","@extra":"history:77:0",messages:[{
    id:8,chat_id:77,date:100,
    content:{"@type":"messageText",text:{text:"Previous account data"}}
  }]});
  assert.equal(app.get("messages").children.length,1);
  await app.get("profile-create").click();
  const created = app.calls.find((c) => c.method === "telegram_profile_create");
  assert.equal(created.args.label, "Отредактиран текст");
  const selected = app.calls.find((c) => c.method === "telegram_profile_select");
  assert.equal(selected.args.profileId,"00000000000000000000000000000001");
  assert.equal(app.relaunchCount(),1);
  assert.equal(app.get("messages").children.length,0);
  assert.equal(app.get("chats").children.length,0);
  assert.equal(app.get("template-choice").children.length,0,"profile switch must clear all private template text");
  assert.equal(app.get("template-import").disabled,true);
  const templateReads = app.calls.filter(c=>c.method==="telegram_template_extensions").length;
  app.handlers.get("telegram:template-extension")({payload:{ok:true,plugin_id:"old-account-templates"}});
  await new Promise((resolve)=>setImmediate(resolve));
  assert.equal(app.calls.filter(c=>c.method==="telegram_template_extensions").length,templateReads,
    "stale file-picker completion must not refresh data of the previous profile");
  app.emit({"@type":"updateNewMessage",message:{
    chat_id:77,id:88,date:200,
    content:{"@type":"messageText",text:{text:"Old session response"}}
  }});
  assert.equal(app.get("messages").children.length,0,"old TDLib events must be quarantined");
  const before = app.sends("getChatHistory").length;
  assert.equal(before,1);
});

test("explicit profile picker switches only to registered profile with app relaunch", async () => {
  const other = "0123456789abcdef0123456789abcdef";
  const app = client([
    {id:"primary",label:"Основен профил"},
    {id:other,label:"Работен акаунт"}
  ]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(app.get("profile-picker").children.length,2);
  app.get("profile-picker").value = other;
  await app.get("profile-switch").click();
  assert.equal(app.relaunchCount(),1);
  assert.equal(app.get("profile-switch").disabled,true);
  const selected = app.calls.filter((c)=>c.method==="telegram_profile_select").at(-1);
  assert.equal(selected.args.profileId,other);
  assert.match(app.get("status").textContent,/Смяна/);
});


test("data-only template extension inserts plain text without automatic Telegram send", async () => {
  const unsafeLookingText = "<img src=x onerror=alert(1)>";
  const app = client(null, [{
    plugin_id:"inert-templates",plugin_name:"Шаблони",template_id:"hello-template",
    label:"Текст",text:unsafeLookingText
  }]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(app.get("template-choice").children.length, 1);
  assert.equal(app.get("template-choice").disabled, false);
  app.emit({
    "@type":"chat",id:909,title:"Тестови шаблони",
    positions:[{order:13,list:{"@type":"chatListMain"}}]
  });
  app.get("chats").children[0].click();
  await app.get("template-insert").click();
  assert.equal(app.get("message").value, unsafeLookingText);
  assert.equal(app.sends("sendMessage").length, 0, "importing text must never automatically send it");
  assert.equal(app.get("messages").children.length, 0, "template content must not become rendered HTML");
});

test("extension import invokes OS picker and does not expose arbitrary user file paths to JavaScript", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(app.get("template-choice").disabled, true);
  await app.get("template-import").click();
  const request = app.calls.find((call) => call.method === "telegram_import_template_extension");
  assert.ok(request, "must call the registered native OS picker");
  assert.equal(request.args, undefined, "JavaScript cannot nominate an arbitrary local file path");
  app.handlers.get("telegram:template-extension")({
    payload:{ok:false,error:"Bad manifest schema"}
  });
  assert.match(app.get("notice").textContent, /Bad manifest schema/);
});

test("template update event refreshes validated list and retains explicit-send workflow", async () => {
  const template = {
    plugin_id:"team-templates",plugin_name:"Екип",template_id:"status-note",
    label:"Статус",text:"Статус на проекта"
  };
  const app = client(null, [template]);
  await new Promise((resolve) => setImmediate(resolve));
  app.handlers.get("telegram:template-extension")({payload:{ok:true,plugin_id:"team-templates"}});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(app.get("template-choice").children.length,1);
  assert.equal(app.get("template-choice").children[0].textContent,"Екип: Статус");
  assert.equal(app.sends("sendMessage").length, 0);
});

test("desktop data-only plugin enable/disable never sends Telegram messages", async () => {
  const app = client(null, [{
    plugin_id: "safe-templates", plugin_name: "Безопасни",
    template_id: "hello", label: "Поздрав", text: "Здравей"
  }]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(app.get("plugin-manager-choice").children.length, 1);
  assert.equal(app.get("template-choice").children.length, 1);
  assert.equal(app.get("plugin-toggle").textContent, "Изключи плъгина");
  await app.get("plugin-toggle").click();
  assert.equal(app.get("template-choice").children.length, 0);
  assert.equal(app.get("template-insert").disabled, true);
  assert.equal(app.get("plugin-toggle").textContent, "Включи плъгина");
  assert.equal(app.sends("sendMessage").length, 0);
  await app.get("plugin-toggle").click();
  assert.equal(app.get("template-choice").children.length, 1);
  assert.equal(app.sends("sendMessage").length, 0);
  const calls = app.calls.filter((call) =>
    call.method === "telegram_set_template_extension_enabled");
  assert.deepEqual(calls.map((call) => call.args.enabled), [false, true]);
});

test("Stars Security Lab opens without login and never sends Telegram requests",async()=>{
  const app=client();
  await new Promise((resolve)=>setImmediate(resolve));
  await app.get("stars-lab-open").click();
  assert.equal(app.get("stars-lab-panel").hidden,false);
  await app.get("stars-lab-checkout").click();
  assert.match(app.get("stars-lab-status").textContent,/заключено/);
  await app.get("stars-lab-client-result").click();
  assert.match(app.get("stars-lab-status").textContent,/заключено/);
  assert.equal(app.sends("sendMessage").length,0);
  assert.equal(app.sends("payments.sendStarsForm").length,0);
  await app.get("stars-lab-receipt").click();
  assert.match(app.get("stars-lab-status").textContent,/САМО ТЕСТ/);
  assert.match(app.get("stars-lab-count").textContent,/1/);
  await app.get("stars-lab-receipt").click();
  assert.match(app.get("stars-lab-count").textContent,/1/);
  assert.equal(app.calls.some(c=>c.method==="telegram_send" &&
    /payment|stars|checkout/i.test(c.args?.request?.["@type"]||"")),false);
  await app.get("stars-lab-close").click();
  assert.equal(app.get("stars-lab-panel").hidden,true);
});

test("Stars Lab reset never fakes a Telegram entitlement",async()=>{
  const app=client();
  await new Promise((resolve)=>setImmediate(resolve));
  await app.get("stars-lab-open").click();
  await app.get("stars-lab-checkout").click();
  await app.get("stars-lab-cancelled").click();
  await app.get("stars-lab-receipt").click();
  assert.match(app.get("stars-lab-status").textContent,/заключено/);
  await app.get("stars-lab-reset").click();
  assert.match(app.get("stars-lab-count").textContent,/0/);
  assert.equal(app.get("stars-lab-log").children.length,0);
});

test("session-only streamer UI redacts chat names, messages, sender filenames and composer content",async()=>{
  const app=client();
  await new Promise(resolve=>setImmediate(resolve));
  app.emit({"@type":"chat",id:707,title:"Личен разговор",
    last_message:{"content":{"@type":"messageText",text:{text:"Чувствителен текст"}}},
    positions:[{order:22,list:{"@type":"chatListMain"}}],unread_count:1});
  assert.equal(app.get("chats").children[0].children[0].children[0].textContent,"Личен разговор");
  app.get("chats").children[0].click();
  app.emit({"@type":"messages","@extra":"history:707:0",messages:[{
    id:501,chat_id:707,date:123,is_outgoing:false,
    content:{"@type":"messageText",text:{text:"Секретно съобщение"}}
  }]});
  assert.equal(app.get("messages").children[0].children[0].textContent,"Секретно съобщение");
  app.get("streamer-mode").checked=true;
  app.get("streamer-mode").listeners.get("change")();
  assert.equal(app.get("chat-title").textContent,"Разговор (скрит)");
  assert.equal(app.get("chats").children[0].children[0].children[0].textContent,"Разговор (скрит)");
  assert.equal(app.get("messages").children[0].children[0].textContent,"Съобщението е скрито");
  assert.equal(app.get("message").type,"password");
  app.get("streamer-mode").checked=false;
  app.get("streamer-mode").listeners.get("change")();
  assert.equal(app.get("messages").children[0].children[0].textContent,"Секретно съобщение");
});

test("only-unread filter ignores read chats but never deletes Telegram data",async()=>{
  const app=client();
  await new Promise(resolve=>setImmediate(resolve));
  for(const [id,unread] of [[801,0],[802,2]]) {
    app.emit({"@type":"chat",id,title:"Разговор "+id,unread_count:unread,
      positions:[{order:id,list:{"@type":"chatListMain"}}]});
  }
  assert.equal(app.get("chats").children.length,2);
  app.get("unread-filter").checked=true;
  app.get("unread-filter").listeners.get("change")();
  assert.equal(app.get("chats").children.length,1);
  assert.equal(app.get("chats").children[0].children[0].children[0].textContent,"Разговор 802");
  app.get("unread-filter").checked=false;
  app.get("unread-filter").listeners.get("change")();
  assert.equal(app.get("chats").children.length,2);
});

test("composer counter and optional confirmation are local; denied sends never invoke TDLib",async()=>{
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(html, /id="confirm-send"/);
  assert.match(html, /id="streamer-mode"/);
  assert.match(html, /id="unread-filter"/);
  assert.match(html, /id="compose-counter"/);
  const app=client(null,[],false);
  await new Promise(resolve=>setImmediate(resolve));
  app.emit({"@type":"chat",id:911,title:"Потвърждение",unread_count:1,
    positions:[{order:12,list:{"@type":"chatListMain"}}]});
  app.get("chats").children[0].click();
  app.get("message").value="Здравей 😀";
  app.get("message").listeners.get("input")();
  assert.equal(app.get("compose-counter").textContent,"9/4096");
  app.get("confirm-send").checked=true;
  app.get("confirm-send").listeners.get("change")();
  await app.get("compose").submit();
  assert.equal(app.sends("sendMessage").length,0);
  assert.equal(app.get("message").value,"Здравей 😀");
});

test("manual TDLib scheduling sends only after explicit click and confirmation",async()=>{
 const app=client();
 await new Promise(r=>setImmediate(r));
 app.emit({"@type":"chat",id:715,title:"Планиран разговор",unread_count:2,
   positions:[{order:100,list:{"@type":"chatListMain"}}]});
 app.get("chats").children[0].click();
 app.get("message").value="Планирано съобщение";
 await app.get("schedule-send").click();
 assert.equal(app.sends("sendMessage").length,0,"empty date must not trigger send");
 const date=new Date(Date.now()+2*3600*1000);
 const p=n=>String(n).padStart(2,"0");
 app.get("schedule-date").value=date.getFullYear()+"-"+p(date.getMonth()+1)+"-"+p(date.getDate())+
    "T"+p(date.getHours())+":"+p(date.getMinutes());
 await app.get("schedule-send").click();
 const sent=app.sends("sendMessage");
 assert.equal(sent.length,1);
 assert.equal(sent[0].options["@type"],"messageSendOptions");
 assert.equal(sent[0].options.scheduling_state["@type"],"messageSchedulingStateSendAtDate");
 assert.equal(sent[0].options.scheduling_state.repeat_period,0);
 assert.equal(sent[0].input_message_content.text.text,"Планирано съобщение");
 assert.equal(app.get("message").value,"");
});
test("scheduling is denied without confirmation even with valid time",async()=>{
 const app=client(null,[],false);
 await new Promise(r=>setImmediate(r));
 app.emit({"@type":"chat",id:716,title:"Няма съгласие",unread_count:1,
   positions:[{order:100,list:{"@type":"chatListMain"}}]});
 app.get("chats").children[0].click();
 app.get("message").value="Не изпращай";
 const date=new Date(Date.now()+7200000);
 const p=n=>String(n).padStart(2,"0");
 app.get("schedule-date").value=date.getFullYear()+"-"+p(date.getMonth()+1)+"-"+p(date.getDate())+
    "T"+p(date.getHours())+":"+p(date.getMinutes());
 await app.get("schedule-send").click();
 assert.equal(app.sends("sendMessage").length,0);
 assert.equal(app.get("message").value,"Не изпращай");
});

test("opted-in secret warning blocks sensitive paste and send when denied",async()=>{
  const app=client(null,[],false);
  await new Promise(r=>setImmediate(r));
  app.emit({"@type":"chat",id:805,title:"Пример",unread_count:1,
    positions:[{order:99,list:{"@type":"chatListMain"}}]});
  app.get("chats").children[0].click();
  app.get("warn-secrets").checked=true;
  app.get("warn-secrets").listeners.get("change")();
  let blocked=false;
  app.get("message").listeners.get("paste")({
    clipboardData:{getData:()=> "password=examplepass123"},
    preventDefault(){blocked=true;}
  });
  assert.equal(blocked,true);
  app.get("message").value="password=examplepass123";
  await app.get("compose").submit();
  assert.equal(app.sends("sendMessage").length,0);
  assert.equal(app.get("message").value,"password=examplepass123");
});
test("secret heuristic is off by default and ordinary draft still sends",async()=>{
  const app=client(null,[],false);
  await new Promise(r=>setImmediate(r));
  app.emit({"@type":"chat",id:806,title:"Пример",unread_count:1,
    positions:[{order:99,list:{"@type":"chatListMain"}}]});
  app.get("chats").children[0].click();
  app.get("message").value="password=examplepass123";
  await app.get("compose").submit();
  assert.equal(app.sends("sendMessage").length,1,
    "Opt-in warning must not turn on silently");
});

test("exDesktop quarantine UI never treats executable archives as enabled plugins",async()=>{
 const app=client();
 await new Promise(r=>setImmediate(r));
 const sha="a".repeat(64);
 app.quarantine.push({id:"safe_sample",name:"Portable sample",version:"1.0",
   format:"eaf",sha256:sha,status:"quarantined",execution_permitted:false});
 await app.get("foreign-plugin-import").click();
 assert.equal(app.calls.some(c=>c.method==="telegram_foreign_plugin_import"),true);
 app.handlers.get("telegram:foreign-plugin")({payload:{ok:true,report:app.quarantine[0]}});
 await new Promise(r=>setImmediate(r));
 assert.equal(app.get("foreign-plugin-choice").children.length,1);
 assert.match(app.get("foreign-plugin-details").textContent,/ЗАБРАНЕНО/);
 assert.equal(app.get("plugin-manager-choice").children.length,0);
 assert.equal(app.sends("sendMessage").length,0);
 await app.get("foreign-plugin-remove").click();
 await new Promise(r=>setImmediate(r));
 assert.equal(app.get("foreign-plugin-choice").children.length,0);
 assert.equal(app.sends("sendMessage").length,0);
});
test("quarantine cannot be bypassed with forged enabled result",async()=>{
 const app=client();
 await new Promise(r=>setImmediate(r));
 app.quarantine.push({id:"bad",name:"Bad",version:"1",format:"plugin",
   sha256:"b".repeat(64),status:"active",execution_permitted:true});
 app.handlers.get("telegram:foreign-plugin")({payload:{ok:true}});
 await new Promise(r=>setImmediate(r));
 assert.equal(app.get("foreign-plugin-choice").children.length,0);
});

test("Ghost Mode suppresses explicit read and opt-in journal keeps only observed deleted/edited text", async () => {
  const app = client();
  await new Promise(resolve => setImmediate(resolve));
  app.emit({ "@type": "updateAuthorizationState", authorization_state: { "@type": "authorizationStateReady" } });
  app.emit({ "@type": "chat", id: 321, title: "Private",
    positions: [{ order: 1, list: { "@type": "chatListMain" } }] });
  app.get("chats").children[0].click();
  app.get("ghost-mode").checked = true;
  app.get("ghost-mode").listeners.get("change")();
  assert.equal(app.get("disable-read-receipts").checked, true);
  const originalReadCalls = app.sends("viewMessages").length;
  const msg = { id: 400, chat_id: 321, date: 1750000000, is_outgoing: false,
    content: {"@type":"messageText",text:{text:"original text"}} };
  app.emit({"@type":"updateNewMessage",message:msg});
  assert.equal(app.sends("viewMessages").length,originalReadCalls,
    "Ghost mode must never issue a viewMessages request");
  app.emit({"@type":"updateDeleteMessages",chat_id:321,message_ids:[400],is_permanent:true,from_cache:false});
  assert.equal(app.get("ghost-journal-list").children[0].textContent,
    "Няма запазени текстове в този разговор.");

  app.get("archive-deleted").checked = true;
  app.get("archive-deleted").listeners.get("change")();
  app.emit({"@type":"updateNewMessage",message:{...msg,id:401}});
  app.emit({"@type":"updateMessageContent",chat_id:321,message_id:401,
    new_content:{"@type":"messageText",text:{text:"edited text"}}});
  app.emit({"@type":"updateDeleteMessages",chat_id:321,message_ids:[401],is_permanent:true,from_cache:false});
  const entries = app.get("ghost-journal-list").children;
  assert.equal(entries.length,2);
  assert.equal(entries[0].children[1].textContent,"edited text");
  assert.equal(entries[1].children[1].textContent,"original text");
  app.get("streamer-mode").checked=true;
  app.get("streamer-mode").listeners.get("change")();
  assert.equal(app.get("ghost-journal-list").children[0].children[1].textContent,
    "Съобщението е скрито");
  app.get("streamer-mode").checked=false;
  app.get("streamer-mode").listeners.get("change")();
  // A cache-only TDLib eviction is NOT a user-deleted message.
  app.emit({"@type":"updateNewMessage",message:{...msg,id:499}});
  app.emit({"@type":"updateDeleteMessages",chat_id:321,message_ids:[499],is_permanent:false,from_cache:true});
  assert.equal(app.get("ghost-journal-list").children.length,2);
  app.get("ghost-journal-clear").click();
  assert.equal(app.get("ghost-journal-list").children[0].textContent,
    "Няма запазени текстове в този разговор.");
  app.emit({"@type":"updateNewMessage",message:{...msg,id:402}});
  app.emit({"@type":"updateDeleteMessages",chat_id:321,message_ids:[402],is_permanent:true,from_cache:false});
  assert.equal(app.get("ghost-journal-list").children.length,1);
  app.emit({ "@type":"updateAuthorizationState",
    authorization_state: {"@type":"authorizationStateClosed"}});
  assert.equal(app.get("archive-deleted").checked,false);
  assert.equal(app.get("ghost-journal-list").children[0].textContent,
    "Няма запазени текстове в този разговор.");
});


test("custom Python plugin requires grant and explicit per-run draft consent, never auto sends",async()=>{
  const hash="a".repeat(64);
  const app=client(null,[],true,[{
    sha256:hash,id:"clean-text",name:"Clean Text",version:"1.0",
    enabled:false,capability:"text.transform_local",runtime:"restricted_python_ast",
  }]);
  await new Promise(resolve=>setImmediate(resolve));
  app.emit({"@type":"updateAuthorizationState",
    authorization_state:{"@type":"authorizationStateReady"}});
  app.emit({"@type":"chat",id:901,title:"Python UI test",
    positions:[{order:1,list:{"@type":"chatListMain"}}]});
  app.get("chats").children[0].click();
  app.get("python-plugin-choice").value=hash;
  app.get("python-plugin-choice").listeners.get("change")();
  assert.equal(app.get("python-plugin-run").disabled,true);
  assert.equal(app.get("python-plugin-grant").disabled,false);
  await app.get("python-plugin-grant").click();
  assert.equal(app.pythonPlugins[0].enabled,true);
  app.get("message").value=" Hello Python ";
  await app.get("python-plugin-run").click();
  assert.equal(app.get("python-plugin-preview").value,"HELLO PYTHON");
  assert.equal(app.get("message").value," Hello Python ");
  assert.equal(app.sends("sendMessage").length,0,
    "Python plugin must not send to Telegram");
  assert.equal(app.get("python-plugin-insert").disabled,false);
  app.get("python-plugin-insert").click();
  assert.equal(app.get("message").value,"HELLO PYTHON");
  assert.equal(app.sends("sendMessage").length,0);
  await app.get("python-plugin-grant").click();
  assert.equal(app.pythonPlugins[0].enabled,false);
  const calls=app.calls.filter(x=>x.method==="telegram_python_plugin_run").length;
  await app.get("python-plugin-run").click();
  assert.equal(app.calls.filter(x=>x.method==="telegram_python_plugin_run").length,calls);
  await app.get("python-plugin-remove").click();
  assert.equal(app.pythonPlugins.length,0);
});

test("Python plugin denied without foreground consent",async()=>{
  const hash="b".repeat(64);
  const app=client(null,[],false,[{
    sha256:hash,id:"no-consent",name:"No Consent",version:"1",
    enabled:false,capability:"text.transform_local",runtime:"restricted_python_ast",
  }]);
  await new Promise(resolve=>setImmediate(resolve));
  app.emit({"@type":"updateAuthorizationState",
    authorization_state:{"@type":"authorizationStateReady"}});
  app.get("python-plugin-choice").value=hash;
  await app.get("python-plugin-grant").click();
  assert.equal(app.pythonPlugins[0].enabled,false);
  assert.equal(app.calls.some(c=>c.method==="telegram_python_plugin_grant"),false);
});


test("global TDLib message search paginates opaque cursor and opens matching chat without sending",async()=>{
  const app=client();
  await new Promise(resolve=>setImmediate(resolve));
  app.emit({"@type":"updateAuthorizationState",
    authorization_state:{"@type":"authorizationStateReady"}});
  app.get("global-search-query").value="важна тема";
  await app.get("global-message-search").submit();
  const first=app.sends("searchMessages")[0];
  assert.equal(first.query,"важна тема");
  assert.equal(first.offset,"");
  assert.equal(first.limit,40);
  assert.equal(first.min_date,0);
  assert.equal(app.get("global-search-more").disabled,true);
  const result={id:1001,chat_id:4242,date:123,content:{
    "@type":"messageText",text:{text:"<svg onload=alert(1)>"}
  }};
  app.emit({"@type":"foundMessages","@extra":first["@extra"],
    messages:[result],next_offset:"opaque+/next=="});
  assert.equal(app.get("global-search-results").children.length,1);
  assert.equal(app.get("global-search-results").children[0].children[1].textContent,
    "<svg onload=alert(1)>","results use plain text, not HTML");
  assert.equal(app.get("global-search-more").disabled,false);
  await app.get("global-search-more").click();
  assert.equal(app.sends("searchMessages").length,2);
  assert.equal(app.sends("searchMessages")[1].offset,"opaque+/next==");
  app.emit({"@type":"foundMessages","@extra":first["@extra"],
    messages:[result,{...result,id:1002,content:{
      "@type":"messageText",text:{text:"следващо"}
    }}],next_offset:""});
  assert.equal(app.get("global-search-results").children.length,2);
  assert.equal(app.get("global-search-more").hidden,true);
  app.get("global-search-results").children[0].click();
  const chatReq=app.sends("getChat").at(-1);
  assert.equal(chatReq.chat_id,4242);
  app.emit({"@type":"chat","@extra":chatReq["@extra"],id:4242,
    title:"Далечен чат",positions:[{order:1,list:{"@type":"chatListMain"}}]});
  assert.equal(app.get("chat-title").textContent,"Далечен чат");
  assert.equal(app.sends("sendMessage").length,0);
});
test("global message search rejects stale replies after logout, input changes and streamer mask",async()=>{
  const app=client();
  await new Promise(resolve=>setImmediate(resolve));
  app.emit({"@type":"updateAuthorizationState",
    authorization_state:{"@type":"authorizationStateReady"}});
  app.get("global-search-query").value="първото";
  await app.get("global-message-search").submit();
  const old=app.sends("searchMessages")[0]["@extra"];
  app.get("global-search-query").value="второто";
  app.get("global-search-query").listeners.get("input")();
  await app.get("global-message-search").submit();
  const fresh=app.sends("searchMessages")[1]["@extra"];
  app.emit({"@type":"foundMessages","@extra":old,messages:[{
    id:10,chat_id:3,content:{"@type":"messageText",text:{text:"private stale"}}}
  ],next_offset:""});
  assert.equal(app.get("global-search-results").children.length,0);
  app.get("streamer-mode").checked=true;
  app.get("streamer-mode").listeners.get("change")();
  app.emit({"@type":"foundMessages","@extra":fresh,messages:[{
    id:11,chat_id:4,content:{"@type":"messageText",text:{text:"private masked"}}}
  ],next_offset:""});
  assert.equal(app.get("global-search-results").children.length,0);
  app.get("streamer-mode").checked=false;
  app.get("streamer-mode").listeners.get("change")();
  app.emit({"@type":"updateAuthorizationState",
    authorization_state:{"@type":"authorizationStateWaitPhoneNumber"}});
  assert.equal(app.get("global-search-query").value,"");
  assert.equal(app.get("global-search-results").children.length,0);
  assert.equal(app.get("global-search-submit").disabled,true);
});
test("native secret chat starts only on explicit private-contact consent, and searches locally",async()=>{
  const app=client();
  await new Promise(resolve=>setImmediate(resolve));
  app.emit({"@type":"updateAuthorizationState",
    authorization_state:{"@type":"authorizationStateReady"}});
  app.emit({"@type":"chat",id:100,title:"Private Contact",
    type:{"@type":"chatTypePrivate",user_id:777},
    positions:[{order:100,list:{"@type":"chatListMain"}}]});
  app.get("chats").children[0].click();
  assert.equal(app.get("new-secret-chat").hidden,false);
  await app.get("new-secret-chat").click();
  const create=app.sends("createNewSecretChat")[0];
  assert.equal(create.user_id,777);
  app.emit({"@type":"chat","@extra":create["@extra"],id:-198,title:"Secret",
    type:{"@type":"chatTypeSecret",secret_chat_id:123},
    positions:[{order:50,list:{"@type":"chatListMain"}}]});
  assert.equal(app.get("chat-title").textContent,"Secret");
  assert.equal(app.get("new-secret-chat").hidden,true);
  app.get("search-query").value="секретно";
  await app.get("message-search").submit();
  assert.equal(app.sends("searchChatMessages").length,0);
  const search=app.sends("searchSecretMessages")[0];
  assert.equal(search.chat_id,-198);
  assert.equal(search.offset,"");
  app.emit({"@type":"foundMessages","@extra":search["@extra"],messages:[{
    id:999,chat_id:-198,content:{"@type":"messageText",text:{text:"секретен отговор"}}
  }]});
  assert.equal(app.get("search-results").children.length,1);
  assert.equal(app.get("search-results").children[0].textContent,"секретен отговор");
  assert.equal(app.sends("sendMessage").length,0);
});
test("native secret-chat request cannot be triggered without user consent",async()=>{
  const app=client(null,[],false);
  await new Promise(resolve=>setImmediate(resolve));
  app.emit({"@type":"updateAuthorizationState",
    authorization_state:{"@type":"authorizationStateReady"}});
  app.emit({"@type":"chat",id:100,title:"Private",
    type:{"@type":"chatTypePrivate",user_id:999},
    positions:[{order:1,list:{"@type":"chatListMain"}}]});
  app.get("chats").children[0].click();
  await app.get("new-secret-chat").click();
  assert.equal(app.sends("createNewSecretChat").length,0);
});


test("safe Spotify link is inserted into the draft only, never sent automatically",async()=>{
  const spotify="https://open.spotify.com/track/"+"a".repeat(22)+"?si=secret&utm_source=copy";
  const app=client(null,[],true,[],spotify);
  await new Promise(resolve=>setImmediate(resolve));
  app.emit({"@type":"updateAuthorizationState",
    authorization_state:{"@type":"authorizationStateReady"}});
  app.emit({"@type":"chat",id:777,title:"Link contact",
    positions:[{order:1,list:{"@type":"chatListMain"}}]});
  app.get("chats").children[0].click();
  assert.equal(app.get("spotify-share").disabled,false);
  app.get("spotify-share").click();
  assert.equal(app.get("message").value,
    "https://open.spotify.com/track/"+"a".repeat(22));
  assert.equal(app.sends("sendMessage").length,0);
});


test("QR authorization uses official TDLib request, rotating scannable local canvas and secure cleanup",async()=>{
  const app=client();
  await new Promise(resolve=>setImmediate(resolve));
  app.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitPhoneNumber"
  }});
  assert.equal(app.get("qr-login-choice").hidden,false);
  assert.equal(app.get("qr-login-panel").hidden,true);
  await app.get("qr-login-start").click();
  assert.equal(app.sends("requestQrCodeAuthentication").length,1);
  assert.equal(app.sends("requestQrCodeAuthentication")[0].other_user_ids.length,0);
  const first="tg://login?token="+"A".repeat(48);
  const second="tg://login?token="+"B".repeat(48);
  app.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitOtherDeviceConfirmation",link:first
  }});
  assert.equal(app.get("login").hidden,true);
  assert.equal(app.get("qr-login-choice").hidden,true);
  assert.equal(app.get("qr-login-panel").hidden,false);
  assert.equal(app.get("qr-login-canvas").hidden,false);
  assert.equal(app.get("qr-login-canvas").width>1,true);
  const before=app.get("qr-login-canvas").drawCount;
  app.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitOtherDeviceConfirmation",link:second
  }});
  assert.equal(app.get("qr-login-canvas").drawCount>before,true);
  for(const id of ["qr-login-status","qr-login-choice","qr-login-panel"]){
    assert.equal(app.get(id).textContent.includes(first),false);
    assert.equal(app.get(id).textContent.includes(second),false);
  }
  app.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateReady"
  }});
  assert.equal(app.get("qr-login-panel").hidden,true);
  assert.equal(app.get("qr-login-canvas").hidden,true);
  assert.equal(app.get("qr-login-canvas").width,1);
  assert.equal(app.get("qr-login-canvas").height,1);
  await app.get("qr-login-start").click();
  assert.equal(app.sends("requestQrCodeAuthentication").length,1,"auth already complete");
});
test("QR invalid or absent TDLib tokens fail closed with no canvas display",async()=>{
  const app=client();
  await new Promise(resolve=>setImmediate(resolve));
  app.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitOtherDeviceConfirmation",link:"https://evil.test/qr?token=x"
  }});
  assert.equal(app.get("qr-login-panel").hidden,false);
  assert.equal(app.get("qr-login-canvas").hidden,true);
  assert.equal(app.get("qr-login-canvas").width,1);
  assert.match(app.get("qr-login-status").textContent,/QR/);
  assert.equal(app.sends("requestQrCodeAuthentication").length,0);
});

test("phone and SMS verification are real TDLib flows with a guarded resend button",async()=>{
  const app=client();
  await new Promise(resolve=>setImmediate(resolve));
  app.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitPhoneNumber"
  }});
  assert.match(app.get("auth-title").textContent,/телефон/);
  app.get("auth-value").value="0888123456";
  await app.get("login").submit();
  assert.equal(app.sends("setAuthenticationPhoneNumber").length,0,
    "invalid international phone numbers never reach Telegram");
  app.get("auth-value").value="+359888123456";
  await app.get("login").submit();
  assert.equal(app.sends("setAuthenticationPhoneNumber")[0].phone_number,"+359888123456");
  app.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitCode",
    code_info:{type:{"@type":"authenticationCodeTypeSms",length:5},
      next_type:{"@type":"authenticationCodeTypeSms"},timeout:0}
  }});
  assert.equal(app.get("auth-code-delivery").hidden,false);
  assert.match(app.get("auth-code-channel").textContent,/SMS/);
  assert.equal(app.get("auth-value").inputMode,"numeric");
  assert.equal(app.get("auth-code-resend").disabled,false);
  await app.get("auth-code-resend").click();
  assert.equal(app.sends("resendAuthenticationCode").length,1);
  assert.equal(app.sends("resendAuthenticationCode")[0].reason,null);
  assert.equal(app.get("auth-code-resend").disabled,true);
  await app.get("auth-code-resend").click();
  assert.equal(app.sends("resendAuthenticationCode").length,1,
    "no duplicate requests before TDLib returns a new state");
  app.get("auth-value").value="12345";
  await app.get("login").submit();
  assert.equal(app.sends("checkAuthenticationCode")[0].code,"12345");
  assert.equal(app.get("auth-value").value,"");
  app.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateReady"
  }});
  assert.equal(app.get("auth-code-delivery").hidden,true);
  assert.equal(app.get("auth-code-channel").textContent,"");
  assert.equal(app.get("auth-code-resend").disabled,true);
});
test("Telegram decides if an SMS fallback exists; app never requests SMS prematurely",async()=>{
  const app=client();
  await new Promise(resolve=>setImmediate(resolve));
  app.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitCode",code_info:{
      type:{"@type":"authenticationCodeTypeTelegramMessage",length:5},
      next_type:{"@type":"authenticationCodeTypeSms"},timeout:45}
  }});
  assert.match(app.get("auth-code-channel").textContent,/Telegram/);
  assert.match(app.get("auth-code-next").textContent,/SMS/);
  assert.equal(app.get("auth-code-resend").disabled,true);
  await app.get("auth-code-resend").click();
  assert.equal(app.sends("resendAuthenticationCode").length,0);
  app.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitCode",code_info:{
      type:{"@type":"authenticationCodeTypeSms",length:5},next_type:null,timeout:0}
  }});
  assert.match(app.get("auth-code-channel").textContent,/SMS/);
  assert.equal(app.get("auth-code-resend").disabled,true);
  await app.get("auth-code-resend").click();
  assert.equal(app.sends("resendAuthenticationCode").length,0);
  app.get("auth-value").value="12345678901234567890123456789012345678901234567890123456789012345";
  await app.get("login").submit();
  assert.equal(app.sends("checkAuthenticationCode").length,0,"oversized code blocked");
  app.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitPhoneNumber"
  }});
  assert.equal(app.get("auth-code-delivery").hidden,true);
});

test("auth-choice starts official QR only AFTER TDLib parameters and supports phone choice",async()=>{
  const app=client();
  await new Promise(resolve=>setImmediate(resolve));
  app.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitTdlibParameters"
  }});
  assert.equal(app.get("auth-methods").hidden,false);
  assert.equal(app.get("auth-method-qr").hidden,false);
  await app.get("auth-method-qr").click();
  assert.match(app.get("auth-method-help").textContent,/QR/);
  assert.equal(app.sends("requestQrCodeAuthentication").length,0,
    "a QR request before API parameters is invalid and must never be sent");
  app.get("api-id").value="12345";
  app.get("api-hash").value="a".repeat(32);
  app.get("database-passphrase").value="test-password-12-characters";
  await app.get("setup").submit();
  assert.equal(app.sends("requestQrCodeAuthentication").length,0);
  app.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitPhoneNumber"
  }});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(app.sends("requestQrCodeAuthentication").length,1);
  assert.deepEqual([...app.sends("requestQrCodeAuthentication")[0].other_user_ids],[]);
  app.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitPhoneNumber"
  }});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(app.sends("requestQrCodeAuthentication").length,1,
    "duplicate waitPhoneNumber update must not trigger QR twice");
  await app.get("auth-method-phone").click();
  assert.match(app.get("auth-method-help").textContent,/телефон/);
  app.get("auth-value").value="+359888123456";
  await app.get("login").submit();
  assert.equal(app.sends("setAuthenticationPhoneNumber").length,1);
  assert.equal(app.sends("setAuthenticationPhoneNumber")[0].phone_number,"+359888123456");
});
test("phone-first login never starts QR until user asks for it",async()=>{
  const app=client();
  await new Promise(resolve=>setImmediate(resolve));
  app.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitTdlibParameters"
  }});
  await app.get("auth-method-phone").click();
  app.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitPhoneNumber"
  }});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(app.sends("requestQrCodeAuthentication").length,0);
  await app.get("auth-method-qr").click();
  assert.equal(app.sends("requestQrCodeAuthentication").length,1);
  app.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateReady"
  }});
  assert.equal(app.get("auth-methods").hidden,true);
  assert.equal(app.get("qr-login-canvas").hidden,true);
});
