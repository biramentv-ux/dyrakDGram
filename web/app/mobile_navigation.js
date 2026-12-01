// Original MIT-licensed responsive navigation for the browser TDWeb client.
// Do not copy Telegram Web K's GPL-3.0 source or assets into this module.
export function installMobileNavigation({doc = document, view = window} = {}) {
  const panel = doc.getElementById('messenger');
  const notice = doc.getElementById('browser-notice');
  const conversation = panel?.querySelector('.conversation');
  if (!notice || !panel || !conversation) return null;
  if (panel.__dyrakMobileNavigation) return panel.__dyrakMobileNavigation;

  const back = doc.createElement('button');
  back.id = 'mobile-back-to-chats';
  back.type = 'button';
  back.className = 'mobile-back-to-chats';
  back.setAttribute('aria-controls', 'chats');

  const isSmallScreen = () => view.matchMedia?.('(max-width: 570px)')?.matches === true;
  function localize() {
    const label = view.DyrakI18n?.t('Разговори') || 'Разговори';
    back.textContent = '← ' + label;
    back.setAttribute('aria-label', label);
  }
  function showList(focus = false) {
    panel.dataset.mobileView = 'chats';
    if (focus && isSmallScreen()) doc.getElementById('chat-search')?.focus?.();
  }
  function showConversation() {
    if (panel.hidden) return;
    panel.dataset.mobileView = 'conversation';
    if (isSmallScreen()) back.focus?.();
  }
  function onBack() { showList(true); }
  back.addEventListener('click', onBack);
  view.addEventListener('dyrakdgram:languagechange', localize);
  conversation.insertBefore(back, conversation.firstChild);
  localize();
  showList(false);

  const api = Object.freeze({
    showList, showConversation,
    reset: () => showList(false),
    destroy() {
      back.removeEventListener('click', onBack);
      view.removeEventListener('dyrakdgram:languagechange', localize);
      back.remove();
      delete panel.__dyrakMobileNavigation;
      delete panel.dataset.mobileView;
    }
  });
  panel.__dyrakMobileNavigation = api;
  return api;
}
