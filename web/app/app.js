// Real Telegram state only. No demo chats. User strings use textContent.
const $ = (id) => document.getElementById(id);
const invoke = window.__TAURI__?.tauri?.invoke;
const listen = window.__TAURI__?.event?.listen;
const chats = new Map();
const messages = new Map();
const history = new Map();
const files = new Map();
let activeChat = null;
let searchTerm = "";
const HISTORY_SIZE = 40;
let loginMethod = null;
let currentState = "";
let toastTimer = null;

function toast(value) {
  $("notice").textContent = String(value);
  $("notice").classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("notice").classList.remove("visible"), 5000);
}

async function request(method, args = {}, extra = "") {
  const payload = { "@type": method, ...args };
  if (extra) payload["@extra"] = extra;
  await invoke("telegram_send", { request: payload });
}

function runtimeStatus(value) {
  $("status").textContent = value === "ready" ? "TDLib е зареден" : value;
  if (value.startsWith("error:")) {
    $("welcome").hidden = false;
    $("messenger").hidden = true;
    $("error").hidden = false;
    $("error").textContent = value.slice(6);
  }
}

const formStates = {
  authorizationStateWaitPhoneNumber: ["Телефон", "Въведи номер с международен код.", "Телефонен номер", "tel", "setAuthenticationPhoneNumber"],
  authorizationStateWaitCode: ["Потвърждение", "Въведи Telegram кода.", "Код", "text", "checkAuthenticationCode"],
  authorizationStateWaitPassword: ["Двустепенна защита", "Въведи Telegram 2FA паролата.", "Парола", "password", "checkAuthenticationPassword"],
  authorizationStateWaitEmailAddress: ["Имейл", "Въведи имейла, поискан от Telegram.", "Имейл", "email", "setAuthenticationEmailAddress"],
  authorizationStateWaitEmailCode: ["Имейл код", "Въведи кода от имейла.", "Код", "text", "checkAuthenticationEmailCode"]
};

function authorization(state) {
  currentState = state;
  if (state === "authorizationStateReady") {
    $("register").hidden = true;
    $("welcome").hidden = true;
    $("messenger").hidden = false;
    refresh();
    return;
  }
  $("welcome").hidden = false;
  $("messenger").hidden = true;
  $("setup").hidden = state !== "authorizationStateWaitTdlibParameters";
  const form = formStates[state];
  $("login").hidden = !form;
  $("register").hidden = state !== "authorizationStateWaitRegistration";
  if (form) {
    $("auth-title").textContent = form[0];
    $("auth-hint").textContent = form[1];
    $("auth-label").textContent = form[2];
    $("auth-value").type = form[3];
    $("auth-value").value = "";
    loginMethod = form[4];
  }
  if (state === "authorizationStateWaitPremiumPurchase") {
    toast("Telegram изисква официален Premium абонамент за този вход. Заобикаляне не се поддържа.");
  }
}

async function configure(event) {
  event.preventDefault();
  try {
    await invoke("telegram_configure", {
      apiId: Number($("api-id").value),
      apiHash: $("api-hash").value.trim(),
      databasePassphrase: $("database-passphrase").value
    });
    $("api-hash").value = "";
    $("database-passphrase").value = "";
    toast("Telegram конфигурацията е изпратена.");
  } catch (error) { toast(error); }
}

async function login(event) {
  event.preventDefault();
  const value = $("auth-value").value.trim();
  const argumentsByMethod = {
    setAuthenticationPhoneNumber: { phone_number: value },
    checkAuthenticationCode: { code: value },
    checkAuthenticationPassword: { password: value },
    setAuthenticationEmailAddress: { email_address: value },
    checkAuthenticationEmailCode: { code: { "@type": "emailAddressAuthenticationCode", code: value } }
  };
  try {
    await request(loginMethod, argumentsByMethod[loginMethod], "login");
    $("auth-value").value = "";
  } catch (error) { toast(error); }
}

async function register(event) {
  event.preventDefault();
  const firstName = $("first-name").value.trim();
  const lastName = $("last-name").value.trim();
  if (!firstName) return;
  try {
    await request("registerUser", { first_name: firstName, last_name: lastName }, "register");
    $("first-name").value = "";
    $("last-name").value = "";
  } catch (error) { toast(error); }
}

function refresh() {
  request("loadChats", { chat_list: { "@type": "chatListMain" }, limit: 50 }, "load")
    .then(() => request("getChats", { chat_list: { "@type": "chatListMain" }, limit: 50 }, "list"))
    .catch(toast);
}

function showOlder() {
  const state = history.get(activeChat);
  const button = $("older");
  button.hidden = !state || state.exhausted;
  button.disabled = !state || state.loading;
  button.textContent = state?.loading ? "Зареждане…" : "Зареди по-стари съобщения";
}

function loadHistory(chatId, older = false) {
  if (chatId === null || chatId === undefined) return;
  const state = history.get(chatId) || { loading: false, exhausted: false, cursor: 0 };
  if (state.loading || (older && state.exhausted)) return;
  state.loading = true;
  history.set(chatId, state);
  if (activeChat === chatId) showOlder();
  const cursor = older ? state.cursor : 0;
  request("getChatHistory", {
    chat_id: chatId, from_message_id: cursor, offset: older ? 1 : 0,
    limit: HISTORY_SIZE, only_local: false
  }, "history:" + chatId + ":" + cursor).catch((error) => {
    state.loading = false;
    showOlder();
    toast(error);
  });
}

function markRead(chatId) {
  if (chatId !== activeChat) return;
  const chatMessages = [...(messages.get(chatId)?.values() || [])];
  const ids = chatMessages.filter((msg) => !msg.is_outgoing).sort((a,b) => b.date-a.date).slice(0, 100).map((msg) => msg.id);
  if (ids.length) request("viewMessages", {
    chat_id: chatId, message_ids: ids, source: { "@type": "messageSourceChatHistory" }, force_read: true
  }, "read").catch(toast);
}

function readText(message) {
  const content = message?.content;
  return content?.["@type"] === "messageText"
    ? content.text?.text || ""
    : content?.["@type"] ? "[" + content["@type"] + "]" : "";
}

function renderChats() {
  const target = $("chats");
  target.replaceChildren();
  const order = (chat) => (chat.positions || []).find((p) => p.list?.["@type"] === "chatListMain")?.order || 0;
  for (const chat of [...chats.values()].sort((a, b) => order(b) - order(a))) {
    if (!String(chat.title || "").toLocaleLowerCase("bg-BG").includes(searchTerm)) continue;
    const btn = document.createElement("button");
    btn.className = "chat" + (chat.id === activeChat ? " active" : "");
    const title = document.createElement("strong");
    title.textContent = chat.title || String(chat.id);
    const preview = document.createElement("span");
    preview.className = "preview";
    preview.textContent = readText(chat.last_message);
    const titleLine = document.createElement("span");
    titleLine.className = "title-line";
    titleLine.append(title);
    if (chat.unread_count > 0) {
      const badge = document.createElement("span");
      badge.className = "unread";
      badge.textContent = String(chat.unread_count > 99 ? "99+" : chat.unread_count);
      titleLine.append(badge);
    }
    btn.append(titleLine, preview);
    btn.addEventListener("click", () => {
      activeChat = chat.id;
      $("chat-title").textContent = chat.title || "Разговор";
      $("message").disabled = $("send").disabled = false;
      if (!messages.has(chat.id)) messages.set(chat.id, new Map());
      renderMessages();
      if (!history.has(chat.id)) loadHistory(chat.id);
      else showOlder();
      markRead(chat.id);
      renderChats();
    });
    target.append(btn);
  }
}

function addMessage(msg) {
  if (!msg || msg.chat_id == null || msg.id == null) return;
  if (!messages.has(msg.chat_id)) messages.set(msg.chat_id, new Map());
  messages.get(msg.chat_id).set(msg.id, msg);
}

function renderMessages() {
  const target = $("messages");
  target.replaceChildren();
  const items = [...(messages.get(activeChat)?.values() || [])].sort((a, b) => a.date - b.date || a.id - b.id);
  for (const msg of items) {
    const item = document.createElement("div");
    item.className = "bubble" + (msg.is_outgoing ? " mine" : "");
    const body = document.createElement("div");
    body.textContent = readText(msg);
    const time = document.createElement("small");
    time.textContent = msg.date ? new Date(msg.date * 1000).toLocaleTimeString("bg-BG", { hour: "2-digit", minute: "2-digit" }) : "";
    item.append(body, time);
    target.append(item);
  }
  target.scrollTop = target.scrollHeight;
}

function eventReceived(event) {
  const type = event?.["@type"];
  if (type === "updateAuthorizationState") authorization(event.authorization_state?.["@type"] || "");
  else if (type?.startsWith("authorizationState")) authorization(type);
  else if (type === "chats") {
    for (const id of event.chat_ids || []) request("getChat", { chat_id: id }, "chat").catch(toast);
  } else if (type === "chat" || type === "updateNewChat") {
    const chat = type === "chat" ? event : event.chat;
    if (chat) { chats.set(chat.id, chat); renderChats(); }
  } else if (type === "updateChatTitle") {
    const chat = chats.get(event.chat_id);
    if (chat) { chat.title = event.title; renderChats(); }
  } else if (type === "updateChatLastMessage") {
    const chat = chats.get(event.chat_id);
    if (chat) { chat.last_message = event.last_message; chat.positions = event.positions; renderChats(); }
  } else if (type === "messages") {
    for (const msg of event.messages || []) addMessage(msg);
    renderMessages();
  } else if (type === "message" || type === "updateNewMessage") {
    const msg = type === "message" ? event : event.message;
    addMessage(msg);
    if (msg?.chat_id === activeChat) renderMessages();
  } else if (type === "error") toast("Telegram: " + (event.message || "Грешка"));
  else if (type === "ok" && event["@extra"] === "load") {
    request("getChats", { chat_list: { "@type": "chatListMain" }, limit: 50 }, "list").catch(toast);
  }
}

async function compose(event) {
  event.preventDefault();
  if (activeChat === null) return;
  const text = $("message").value.trim();
  if (!text) return;
  $("message").value = "";
  try {
    await request("sendMessage", {
      chat_id: activeChat,
      input_message_content: {
        "@type": "inputMessageText",
        text: { "@type": "formattedText", text, entities: [] }
      }
    }, "sent");
  } catch (error) { $("message").value = text; toast(error); }
}

async function boot() {
  $("setup").addEventListener("submit", configure);
  $("login").addEventListener("submit", login);
  $("compose").addEventListener("submit", compose);
  $("refresh").addEventListener("click", refresh);
  $("logout").addEventListener("click", () => {
    if (confirm("Да излезеш от Telegram на това устройство?")) request("logOut").catch(toast);
  });
  if (!invoke || !listen) {
    runtimeStatus("error: Отвори приложението чрез Tauri, не като обикновена HTML страница.");
    return;
  }
  await listen("telegram:event", (event) => eventReceived(event.payload));
  await listen("telegram:status", (event) => {
    runtimeStatus(String(event.payload));
    if (event.payload === "ready") request("getAuthorizationState").catch(toast);
  });
  try {
    const status = await invoke("telegram_status");
    runtimeStatus(status);
    if (status === "ready") await request("getAuthorizationState");
    if (status === "starting") {
      setTimeout(async () => {
        try {
          const next = await invoke("telegram_status");
          runtimeStatus(next);
          if (next === "ready") await request("getAuthorizationState");
        } catch (error) { toast(error); }
      }, 750);
    }
  } catch (error) { runtimeStatus("error: " + String(error)); }
}
boot();
