// Offline, self-hosted UI localization for both Tauri WebView and TDWeb.
// The Bulgarian source strings are the stable catalogue keys. Never translate
// Telegram messages, chat titles, user drafts or imported plugin metadata.
(function (root) {
  "use strict";
  const locales = Object.freeze(["bg", "en", "ru"]);
  const storageKey = "dyrakdgram.ui.language.v1";
  const packs = root.DyrakLanguagePacks || {};
  const known = new Set(locales);
  const elements = new WeakMap();
  const textSources = new WeakMap();
  const excludedIds = new Set([
    "chats", "messages", "search-results", "notice", "profile-picker", "chat-title",
    "forward-target", "template-choice", "plugin-manager-choice",
    "foreign-plugin-choice", "foreign-plugin-details", "signed-plugin-choice",
    "signed-plugin-details", "signed-plugin-status", "signed-plugin-preview",
    "stars-lab-log", "search-query", "message", "chat-search", "auth-value",
    "ghost-journal-list",
  ]);
  const excludedTags = new Set(["SCRIPT", "STYLE", "CODE", "TEXTAREA", "INPUT", "NOSCRIPT", "PRE"]);
  const attrs = Object.freeze(["placeholder", "title", "aria-label"]);
  const normalize = (value) => (typeof value === "string" ? value.toLowerCase().split(/[-_]/)[0] : "");
  function initialLanguage() {
    try {
      const stored = root.localStorage?.getItem(storageKey);
      if (known.has(stored)) return stored;
    } catch (_) { /* storage may be unavailable in a WebView */ }
    const browserLanguage = normalize(root.navigator?.language);
    return known.has(browserLanguage) ? browserLanguage : "bg";
  }
  let locale = initialLanguage();

  function t(source, values) {
    if (typeof source !== "string") return source;
    let translated = packs[locale]?.[source] || packs.bg?.[source] || source;
    if (values && typeof values === "object") {
      translated = translated.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g,
        (full, key) => Object.prototype.hasOwnProperty.call(values, key)
          ? String(values[key]) : full);
    }
    return translated;
  }

  function excluded(node) {
    for (let current = node?.parentElement || node; current; current = current.parentElement) {
      if (current.id && excludedIds.has(current.id)) return true;
      if (excludedTags.has(current.tagName)) return true;
      if (current.getAttribute?.("data-i18n-ignore") === "true") return true;
    }
    return false;
  }

  function localizeText(node) {
    if (!node || excluded(node)) return;
    const current = node.nodeValue;
    if (!current || !current.trim()) return;
    const recorded = textSources.get(node);
    let source = recorded?.source;
    if (!recorded || current !== recorded.last) {
      source = current.trim();
    }
    // Only known UI keys are translated. Unknown incoming/user strings remain
    // byte-for-byte untouched, including mixed sender/plugin metadata.
    if (!Object.prototype.hasOwnProperty.call(packs.bg || {}, source)) return;
    const next = t(source);
    const result = current.replace(current.trim(), next);
    textSources.set(node, {source, last: result});
    if (node.nodeValue !== result) node.nodeValue = result;
  }

  function localizeAttrs(element) {
    if (!element || element.nodeType !== 1 || excluded(element)) return;
    let record = elements.get(element);
    if (!record) {
      record = {};
      elements.set(element, record);
    }
    for (const attr of attrs) {
      const current = element.getAttribute(attr);
      if (current === null) continue;
      let source = record[attr]?.source;
      if (!record[attr] || current !== record[attr].last) source = current;
      if (!Object.prototype.hasOwnProperty.call(packs.bg || {}, source)) continue;
      const result = t(source);
      record[attr] = {source, last: result};
      if (result !== current) element.setAttribute(attr, result);
    }
  }

  function localizeTree(rootNode) {
    if (!rootNode || typeof document === "undefined") return;
    if (rootNode.nodeType === 3) {
      localizeText(rootNode);
      return;
    }
    if (rootNode.nodeType === 1) localizeAttrs(rootNode);
    if (!rootNode.ownerDocument?.createTreeWalker && !document.createTreeWalker) return;
    const walker = document.createTreeWalker(rootNode, 1 | 4);
    while (walker.nextNode()) {
      if (walker.currentNode.nodeType === 3) localizeText(walker.currentNode);
      else localizeAttrs(walker.currentNode);
    }
  }

  function apply() {
    if (typeof document === "undefined") return;
    if (document.documentElement) document.documentElement.lang = locale;
    if (document.body) localizeTree(document.body);
    const picker = document.getElementById?.("language-picker");
    if (picker && picker.value !== locale) picker.value = locale;
  }

  function setLanguage(value) {
    if (!known.has(value)) return false;
    locale = value;
    try { root.localStorage?.setItem(storageKey, locale); } catch (_) { /* no persistence */ }
    apply();
    if (typeof root.dispatchEvent === "function" && typeof root.CustomEvent === "function") {
      root.dispatchEvent(new root.CustomEvent("dyrakdgram:languagechange", {detail: {locale}}));
    }
    return true;
  }

  function bootstrap() {
    const picker = document.getElementById("language-picker");
    if (picker) {
      picker.value = locale;
      picker.addEventListener("change", () => setLanguage(picker.value));
    }
    apply();
    if (typeof MutationObserver === "function" && document.body) {
      new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          if (mutation.type === "characterData") localizeText(mutation.target);
          else if (mutation.type === "childList")
            for (const added of mutation.addedNodes) localizeTree(added);
        }
      }).observe(document.body, {subtree: true, childList: true, characterData: true});
    }
  }

  root.DyrakI18n = Object.freeze({
    get locale() { return locale; },
    supported: locales,
    t,
    setLanguage,
    apply,
  });
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", bootstrap, {once: true});
    } else {
      bootstrap();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
