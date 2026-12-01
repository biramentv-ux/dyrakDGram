// Advisory only: TDLib is authoritative for Telegram's connection state.
// Browser navigator.onLine cannot guarantee Telegram server connectivity.
// No requests, drafts, credentials, history or message data are stored here.
const LABELS = Object.freeze({
  bg: {
    browser: 'Браузърът отчита прекъсната мрежа. TDWeb ще опита да се възстанови; не затваряй страницата с незапазена чернова.',
    waiting: 'Telegram чака интернет. TDWeb ще опита да се свърже автоматично.',
    connecting: 'Свързване към Telegram…',
    proxy: 'Свързване към Telegram чрез прокси…',
    updating: 'Telegram синхронизира разговорите…'
  },
  en: {
    browser: 'The browser reports no network. TDWeb will try to recover; keep the page open if you have an unsaved draft.',
    waiting: 'Telegram is waiting for network access. TDWeb will reconnect automatically when possible.',
    connecting: 'Connecting to Telegram…',
    proxy: 'Connecting to Telegram through a proxy…',
    updating: 'Telegram is syncing conversations…'
  },
  ru: {
    browser: 'Браузер сообщает об отсутствии сети. TDWeb попытается восстановить связь; не закрывайте страницу с несохранённым черновиком.',
    waiting: 'Telegram ожидает сеть. TDWeb попробует подключиться автоматически.',
    connecting: 'Подключение к Telegram…',
    proxy: 'Подключение к Telegram через прокси…',
    updating: 'Telegram синхронизирует чаты…'
  }
});
const STATES = Object.freeze({
  connectionStateWaitingForNetwork: 'waiting',
  connectionStateConnecting: 'connecting',
  connectionStateConnectingToProxy: 'proxy',
  connectionStateUpdating: 'updating'
});
export function installBrowserConnectionHealth({doc = document, view = window} = {}) {
  const notice = doc.getElementById('browser-notice');
  if (!notice) return null;
  if (notice.__dyrakHealth) return notice.__dyrakHealth;

  const warning = doc.createElement('p');
  warning.id = 'browser-connection-warning';
  warning.className = 'browser-connection-warning';
  warning.setAttribute('role', 'status');
  warning.setAttribute('aria-live', 'polite');
  warning.hidden = true;
  notice.insertAdjacentElement('afterend', warning);

  let telegramState = null;
  let browserOnline = view.navigator?.onLine !== false;
  function update() {
    const lang = view.DyrakI18n?.locale;
    const words = LABELS[lang] || LABELS.bg;
    // Once TDLib reports ready, a possibly unreliable navigator.onLine value
    // must not override its authoritative connection state.
    const key = telegramState === 'connectionStateReady' ? null :
      (!browserOnline ? 'browser' : STATES[telegramState] || null);
    warning.textContent = key ? words[key] : '';
    warning.hidden = !key;
    warning.dataset.networkStatus = key || 'ready';
  }
  function onOnline() { browserOnline = true; update(); }
  function onOffline() { browserOnline = false; update(); }
  view.addEventListener('online', onOnline);
  view.addEventListener('offline', onOffline);
  view.addEventListener('dyrakdgram:languagechange', update);
  update();

  const api = Object.freeze({
    setTelegramState(type) { telegramState = typeof type === 'string' ? type : null; update(); },
    reset() { telegramState = null; update(); },
    destroy() {
      view.removeEventListener('online', onOnline);
      view.removeEventListener('offline', onOffline);
      view.removeEventListener('dyrakdgram:languagechange', update);
      warning.remove();
      delete notice.__dyrakHealth;
    }
  });
  notice.__dyrakHealth = api;
  return api;
}
