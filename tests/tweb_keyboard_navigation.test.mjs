import test from 'node:test';
import assert from 'node:assert/strict';
import {handleKeyboardNavigation, installKeyboardNavigation} from '../web/app/keyboard_navigation.js';

function fixture() {
  const elements = new Map();
  let doc;
  function element(id, extra = {}) {
    const el = {id, hidden: false, disabled: false, selected: false,
      closest: () => null,
      focus() {doc.activeElement = el;},
      blur() {if (doc.activeElement === el) doc.activeElement = null;},
      select() {el.selected = true;}, ...extra};
    elements.set(id, el);
    return el;
  }
  const messenger = element('messenger');
  const search = element('chat-search');
  const global = element('global-search-query');
  const composer = element('message');
  const chats = [element('chat1'), element('chat2'), element('chat3')];
  const listeners = new Map();
  doc = {activeElement: composer, getElementById: id => elements.get(id),
    querySelectorAll: selector => selector === '#chats button.chat' ? chats : [],
    addEventListener(name, fn) {listeners.set(name, fn);}};
  const event = (key, props = {}) => ({key, ctrlKey: false, metaKey: false, shiftKey: false,
    altKey: false, repeat: false, defaultPrevented: false, isComposing: false,
    prevented: false, preventDefault() {this.prevented = true;}, ...props});
  return {doc, messenger, search, global, composer, chats, event, listeners};
}

test('Ctrl+K and Cmd+K focus local chat search without touching the composer', () => {
  for (const modifier of [{ctrlKey: true}, {metaKey: true}]) {
    const f = fixture();
    const e = f.event('k', modifier);
    assert.equal(handleKeyboardNavigation(e, f.doc), true);
    assert.equal(f.doc.activeElement, f.search);
    assert.equal(f.search.selected, true);
    assert.equal(e.prevented, true);
  }
});

test('Ctrl+Shift+K focuses only enabled global search', () => {
  const f = fixture();
  const opts = {ctrlKey: true, shiftKey: true};
  assert.equal(handleKeyboardNavigation(f.event('K', opts), f.doc), true);
  assert.equal(f.doc.activeElement, f.global);
  f.global.disabled = true;
  assert.equal(handleKeyboardNavigation(f.event('k', opts), f.doc), false);
});

test('Arrow navigation moves focus, never activates a chat or sends messages', () => {
  const f = fixture();
  f.doc.activeElement = f.search;
  assert.equal(handleKeyboardNavigation(f.event('ArrowDown'), f.doc), true);
  assert.equal(f.doc.activeElement, f.chats[0]);
  assert.equal(handleKeyboardNavigation(f.event('ArrowDown'), f.doc), true);
  assert.equal(f.doc.activeElement, f.chats[1]);
  assert.equal(handleKeyboardNavigation(f.event('ArrowUp'), f.doc), true);
  assert.equal(f.doc.activeElement, f.chats[0]);
  assert.equal(handleKeyboardNavigation(f.event('ArrowUp'), f.doc), true);
  assert.equal(f.doc.activeElement, f.search);
  assert.equal(handleKeyboardNavigation(f.event('Enter'), f.doc), false);
});

test('Escape leaves the search query unchanged and does not touch message drafts', () => {
  const f = fixture();
  f.search.value = 'private search';
  f.composer.value = 'draft text';
  f.doc.activeElement = f.search;
  assert.equal(handleKeyboardNavigation(f.event('Escape'), f.doc), true);
  assert.equal(f.search.value, 'private search');
  assert.equal(f.composer.value, 'draft text');
  assert.equal(f.doc.activeElement, null);
});

test('Hidden messenger, disabled search and browser/system shortcuts are not intercepted', () => {
  const f = fixture();
  f.messenger.hidden = true;
  assert.equal(handleKeyboardNavigation(f.event('k', {ctrlKey: true}), f.doc), false);
  f.messenger.hidden = false;
  f.search.disabled = true;
  assert.equal(handleKeyboardNavigation(f.event('k', {ctrlKey: true}), f.doc), false);
  f.search.disabled = false;
  for (const properties of [{altKey: true, ctrlKey: true}, {repeat: true, ctrlKey: true},
    {isComposing: true, ctrlKey: true}, {defaultPrevented: true, ctrlKey: true},
    {ctrlKey: true, metaKey: true}]) {
    assert.equal(handleKeyboardNavigation(f.event('k', properties), f.doc), false);
  }
});

test('Navigation is installed once', () => {
  const f = fixture();
  let count = 0;
  f.doc.addEventListener = () => {count += 1;};
  installKeyboardNavigation(f.doc);
  installKeyboardNavigation(f.doc);
  assert.equal(count, 1);
});
