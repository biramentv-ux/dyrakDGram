// Independent, dependency-free keyboard navigation for the dyrakDGram UI.
// This file contains no Telegram Web K / GPL-licensed source code.
const CHAT_BUTTON_SELECTOR = '#chats button.chat';

function available(element) {
  return Boolean(element && !element.disabled && !element.hidden && !element.closest?.('[hidden]'));
}

function focusAndSelect(element, event) {
  if (!available(element)) return false;
  event.preventDefault();
  element.focus();
  element.select?.();
  return true;
}

export function handleKeyboardNavigation(event, doc) {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.repeat) return false;
  if (!available(doc.getElementById('messenger'))) return false;
  const key = String(event.key || '').toLowerCase();
  const active = doc.activeElement;
  const search = doc.getElementById('chat-search');
  const modifier = (event.ctrlKey || event.metaKey) && !(event.ctrlKey && event.metaKey);

  // Never send a message or invoke Telegram from a keyboard shortcut.
  if (modifier && key === 'k') {
    return focusAndSelect(doc.getElementById(event.shiftKey ? 'global-search-query' : 'chat-search'), event);
  }
  if (event.ctrlKey || event.metaKey || event.shiftKey) return false;

  if (key === 'escape' && (active === search || active === doc.getElementById('global-search-query'))) {
    event.preventDefault();
    active.blur(); // Keep the search query and draft untouched.
    return true;
  }
  const buttons = [...doc.querySelectorAll(CHAT_BUTTON_SELECTOR)].filter(available);
  if (key === 'arrowdown' && active === search && buttons.length) {
    event.preventDefault();
    buttons[0].focus();
    return true;
  }
  const current = buttons.indexOf(active);
  if (current < 0 || (key !== 'arrowup' && key !== 'arrowdown')) return false;
  if (key === 'arrowup' && current === 0) {
    if (!available(search)) return false;
    event.preventDefault();
    search.focus();
    return true;
  }
  const next = buttons[current + (key === 'arrowdown' ? 1 : -1)];
  if (!next) return false; // Preserve native focus behavior at list boundaries.
  event.preventDefault();
  next.focus();
  return true;
}

export function installKeyboardNavigation(doc = document) {
  if (doc.__dyrakKeyboardNavigationInstalled) return;
  doc.__dyrakKeyboardNavigationInstalled = true;
  doc.addEventListener('keydown', (event) => handleKeyboardNavigation(event, doc));
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => installKeyboardNavigation(document), {once: true});
  } else {
    installKeyboardNavigation(document);
  }
}
