import test from 'node:test';
import assert from 'node:assert/strict';
import {installMobileNavigation} from '../web/app/mobile_navigation.js';
import {installBrowserConnectionHealth} from '../web/app/connection_health.js';

function fakeEnvironment({browser = true, narrow = true, online = true, locale = 'bg'} = {}) {
  const handlers = new Map(), elements = new Map();
  function el(id) {
    return {
      id, hidden: false, dataset: {}, attributes: {}, children: [], textContent: '', focused: false,
      setAttribute(name, val) {this.attributes[name] = val;},
      addEventListener(name, fn) {this.handlers ||= new Map(); this.handlers.set(name, fn);},
      removeEventListener(name) {this.handlers?.delete(name);},
      focus() {this.focused = true;},
      remove() {this.removed = true;},
      insertBefore(element) {this.children.unshift(element);},
      insertAdjacentElement(_where, element) {this.next = element;}
    };
  }
  const panel = el('messenger'), conversation = el('conversation'),
    notice = el('browser-notice'), search = el('chat-search');
  panel.querySelector = query => query === '.conversation' ? conversation : null;
  elements.set('messenger', panel); elements.set('chat-search', search);
  if (browser) elements.set('browser-notice', notice);
  const doc = {
    createElement: tag => ({...el(tag), tagName: tag.toUpperCase()}),
    getElementById: id => elements.get(id) || null
  };
  const view = {
    navigator: {onLine: online},
    matchMedia: () => ({matches: narrow}),
    DyrakI18n: {locale, t(value) {return this.locale === 'en' && value === 'Разговори' ? 'Chats' : value;}},
    addEventListener: (type, cb) => handlers.set(type, cb),
    removeEventListener: type => handlers.delete(type)
  };
  const emit = type => handlers.get(type)?.();
  return {doc, view, panel, conversation, notice, search, emit, handlers};
}

test('Browser-only feature cannot affect Tauri when browser shell is absent', () => {
  const env = fakeEnvironment({browser: false});
  assert.equal(installMobileNavigation(env), null);
  assert.equal(installBrowserConnectionHealth(env), null);
});

test('Mobile chat navigation changes only the visible pane and preserves search input', () => {
  const env = fakeEnvironment();
  env.search.value = 'important chat';
  const api = installMobileNavigation(env);
  assert.equal(env.panel.dataset.mobileView, 'chats');
  assert.equal(env.conversation.children.length, 1);
  api.showConversation();
  assert.equal(env.panel.dataset.mobileView, 'conversation');
  assert.equal(env.conversation.children[0].focused, true);
  env.conversation.children[0].handlers.get('click')();
  assert.equal(env.panel.dataset.mobileView, 'chats');
  assert.equal(env.search.focused, true);
  assert.equal(env.search.value, 'important chat');
});

test('No mobile focus-stealing on desktop-sized screens and hidden messenger', () => {
  const env = fakeEnvironment({narrow: false});
  const api = installMobileNavigation(env);
  api.showConversation();
  assert.equal(env.panel.dataset.mobileView, 'conversation');
  assert.equal(env.conversation.children[0].focused, false);
  env.panel.hidden = true;
  api.reset();
  api.showConversation();
  assert.equal(env.panel.dataset.mobileView, 'chats');
});

test('Mobile view tracks UI language and installs only once', () => {
  const env = fakeEnvironment({locale: 'en'});
  const api = installMobileNavigation(env);
  assert.equal(installMobileNavigation(env), api);
  assert.equal(env.conversation.children.length, 1);
  assert.equal(env.conversation.children[0].textContent, '← Chats');
  env.view.DyrakI18n.locale = 'bg';
  env.emit('dyrakdgram:languagechange');
  assert.equal(env.conversation.children[0].textContent, '← Разговори');
  api.destroy();
  assert.equal(env.panel.dataset.mobileView, undefined);
  assert.equal(env.conversation.children[0].removed, true);
});

test('Connectivity warning is hidden when browser is online and no Telegram event exists', () => {
  const env = fakeEnvironment();
  const api = installBrowserConnectionHealth(env);
  assert.equal(env.notice.next.hidden, true);
  assert.equal(installBrowserConnectionHealth(env), api);
  assert.equal(env.notice.next.attributes['aria-live'], 'polite');
});

test('Browser offline is advisory; TDLib ready overrides a stale offline signal', () => {
  const env = fakeEnvironment({online: false});
  const api = installBrowserConnectionHealth(env);
  assert.equal(env.notice.next.hidden, false);
  assert.match(env.notice.next.textContent, /Браузърът/);
  api.setTelegramState('connectionStateReady');
  assert.equal(env.notice.next.hidden, true);
  api.setTelegramState('connectionStateWaitingForNetwork');
  assert.equal(env.notice.next.hidden, false);
  assert.equal(env.notice.next.dataset.networkStatus, 'browser');
});

test('TDLib connection states drive status, without transmitting or queueing messages', () => {
  const env = fakeEnvironment();
  const api = installBrowserConnectionHealth(env);
  api.setTelegramState('connectionStateWaitingForNetwork');
  assert.match(env.notice.next.textContent, /чака интернет/);
  api.setTelegramState('connectionStateConnecting');
  assert.match(env.notice.next.textContent, /Свързване/);
  api.setTelegramState('connectionStateConnectingToProxy');
  assert.match(env.notice.next.textContent, /прокси/);
  api.setTelegramState('connectionStateUpdating');
  assert.match(env.notice.next.textContent, /синхронизира/);
  api.setTelegramState('connectionStateReady');
  assert.equal(env.notice.next.hidden, true);
});

test('Online/offline events and BG/EN/RU language changes rerender and cleanup', () => {
  const env = fakeEnvironment();
  const api = installBrowserConnectionHealth(env);
  env.view.navigator.onLine = false;
  env.emit('offline');
  assert.match(env.notice.next.textContent, /Браузърът/);
  env.view.DyrakI18n.locale = 'ru';
  env.emit('dyrakdgram:languagechange');
  assert.match(env.notice.next.textContent, /Браузер/);
  env.view.DyrakI18n.locale = 'en';
  env.emit('dyrakdgram:languagechange');
  assert.match(env.notice.next.textContent, /browser reports/);
  env.view.navigator.onLine = true;
  env.emit('online');
  assert.equal(env.notice.next.hidden, true);
  api.destroy();
  assert.equal(env.handlers.has('offline'), false);
  assert.equal(env.notice.next.removed, true);
});
