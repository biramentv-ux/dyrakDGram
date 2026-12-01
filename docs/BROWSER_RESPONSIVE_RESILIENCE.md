# Independent browser usability increment: mobile navigation and reconnect state

Reference product: [Telegram Web K](https://github.com/morethanwords/tweb).
**License:** Telegram Web K is GPL-3.0; dyrakDGram application code is MIT. The changes here are independent UI code based on product-level interaction requirements only. They do **not** copy upstream source, CSS or assets.

## Included (browser TDWeb mode only)

### 📱 Mobile-first single-pane chat navigation
- On viewports up to 570px wide, show either the chat list or the active conversation rather than forcing two vertically stacked panes.
- Opening a chat through any existing code path switches to the conversation and focuses a dedicated back button.
- The `← Разговори / Chats` back button returns to the list and focuses chat search.
- Preserve in-memory message drafts, filter text, current chat selection and authorization state on pane switching.
- BG/EN/RU language control is respected through the existing first-party translation API.
- Desktop Tauri, Flutter clients and browser viewports wider than 570px retain their existing layouts.
- Navigating between panes **never triggers** a Telegram API request or a send.

### 🔌 Accurate, non-persistent connectivity feedback
- The browser module observes the browser's online/offline hints and the application's *real* TDLib `updateConnectionState` events.
- Surface a localized advisory only when Telegram is connecting, syncing, waiting for network, or the browser reports offline.
- When TDLib reports `connectionStateReady`, its status overrides an unreliable browser-offline hint.
- UI indicates TDWeb may reconnect automatically. It does **not** claim a successful reconnection or send messages itself.
- No service worker, offline message queue, cache of Telegram chats, stored API credentials or background network polling is introduced.
- After logout or authorization reset, stale connection warnings are cleared. Messages continue to be handled exclusively by the existing TDLib adapter.

## Release blockers not addressed by this UI work

- **No verified Telegram production-account login** or media send/receive using two controlled accounts.
- **No Safari/iOS, Android or screen-reader acceptance evidence** for this responsive layout.
- **No production-grade offline PWA guarantee.** The current browser alpha remains an HTTPS WebAssembly client with a manifest only; this PR does not add a service worker.
- Native TDLib binary integration, session revocation, secure multi-account background notifications and calls remain separately gated.

## Verification

Run the new fast checks:
```bash
node --check web/app/mobile_navigation.js
node --check web/app/connection_health.js
node --test tests/browser_resilience.test.mjs
```

Continue with the existing browser bundle tests, Chromium functional checks, translation parity, CI security checks and real browser QA on the exact candidate SHA.

**Manual browser QA:** at 390px open chat, return to list, search and reopen; rotate to landscape; switch BG/EN/RU; disable the network and re-enable it with DevTools; compare warning with TDLib update state; ensure drafts survive pane changes; verify logout clears stale state.

This increment makes the UI more usable but is not Telegram Web K feature parity or a production-certified Telegram client.
