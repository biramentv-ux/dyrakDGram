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
  }
  addEventListener(name, callback) {
    this.listeners.set(name, callback);
  }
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

function client() {
  const elements = new Map();
  const handlers = new Map();
  const calls = [];
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, new Node(id));
    return elements.get(id);
  };
  const sandbox = {
    window: {
      __TAURI__: {
        tauri: {
          invoke: async (method, args) => {
            calls.push({ method, args });
            return method === "telegram_status" ? "ready" : undefined;
          }
        },
        event: {
          listen: async (name, fn) => { handlers.set(name, fn); }
        }
      }
    },
    document: {
      getElementById: get,
      createElement: () => new Node(),
    },
    setTimeout: () => 1,
    clearTimeout: () => {},
    confirm: () => true,
    console,
    Date,
    Map,
  };
  const code = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  runInNewContext(code, sandbox, { filename: "app.js" });
  const emit = (payload) => handlers.get("telegram:event")({ payload });
  const sends = (method) => calls
    .filter((call) => call.method === "telegram_send" && call.args.request["@type"] === method)
    .map((call) => call.args.request);
  return { get, calls, handlers, emit, sends };
}

test("TDLib login and chat messages are forwarded via real native IPC", async () => {
  const app = client();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(app.sends("getAuthorizationState").length, 1);

  app.emit({ "@type": "updateAuthorizationState", authorization_state: { "@type": "authorizationStateWaitTdlibParameters" } });
  assert.equal(app.get("setup").hidden, false);

  app.get("api-id").value = "12345";
  app.get("api-hash").value = "a".repeat(32);
  await app.get("setup").submit();
  const config = app.calls.find((call) => call.method === "telegram_configure");
  assert.equal(config.args.apiId, 12345);
  assert.equal(config.args.apiHash, "a".repeat(32));
  assert.equal(app.get("api-hash").value, "");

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
    "@type": "messages",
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
