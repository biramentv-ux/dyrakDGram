# Telegram Web K (tweb) reference study and clean-room browser improvements

Source reviewed: https://github.com/morethanwords/tweb (Telegram Web K), default branch `master`, 2026-12-01.

## License boundary (mandatory)

Upstream **tweb is GPL-3.0-only**; dyrakDGram currently has no repository-wide public license declaration. Do **not** copy, translate, or adapt tweb source, CSS, templates, icons, bundler output or other protectable assets into this project without reviewing GPL obligations and obtaining any permissions necessary. This PR implements original code using only general interaction requirements and the existing dyrakDGram DOM. GPL-based embedding/forking needs a separately reviewed licensing and distribution decision, with corresponding source obligations. This note is not legal advice.

## Systems are different

- **Telegram Web K:** browser-native TypeScript application built around its own MTProto web client and browser storage.
- **dyrakDGram:** native Tauri/Rust clients through official TDLib, Flutter clients through TDLib, and a static TDWeb/WASM browser alpha.
- No safe drop-in of tweb into TDWeb; authentication, persistence, updates and APIs are not interchangeable. Never silently migrate Telegram sessions, user credentials or local encryption keys.

## Original, narrowly scoped implementation in this PR

- Ctrl/Cmd+K focuses the **local chat filter**.
- Ctrl/Cmd+Shift+K focuses **global Telegram message search** when already authorized and enabled.
- From the local chat filter, Down Arrow focuses the first visible chat. Up/Down Arrow moves focus between displayed chats. Pressing Enter/Space on a focused chat retains the existing native button action.
- Escape releases focus from either search input, without removing queries or saved drafts.
- The handler has **no TDLib calls, no network requests, no message send, no extension privileges**, and never executes untrusted data.
- Applies to the shared desktop WebView and static TDWeb browser UI. This is original implementation, **not copied tweb code**.

## Next independently implemented stages (not completed by this PR)

| Priority | Feature | Acceptance gate |
| --- | --- | --- |
| P0 | Real TDWeb authentication, QR refresh, reconnect | Two consenting test accounts; successful login and bidirectional text/media delivery over real network |
| P0 | Keyboard navigation, focus visibility and accessibility | Chromium, Firefox, Safari; screen readers; reduced motion; BG/EN/RU |
| P1 | Media previews, downloads, voice messages, GIF/stickers | Real device and cross-origin security checks; only supported Telegram API behavior |
| P1 | Faster chat list, virtualized history, responsive layout | Large chats and low-memory mobile browser profiles without UI lockups |
| P1 | PWA offline/error/reconnect banners and safe cache management | No secrets in cache/logs; stale assets recover reliably |
| P2 | Calls, multi-account and extensions | Separate platform, protocol and sandbox feasibility reviews |

## Test and release gates

Run `node --test tests/tweb_keyboard_navigation.test.mjs` and the existing browser bundle/Chromium checks. The module does not claim that the full Telegram Web K feature set has been integrated. CI mocks do **not** prove browser account login or real-device compatibility. Do not merge this PR into a production release until green exact-commit CI and independent regression checks.
