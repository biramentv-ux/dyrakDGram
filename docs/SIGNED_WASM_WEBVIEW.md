# Signed WASM plugins in dyrakDGram UI (browser + desktop WebView)

## Current verified scope
Source implementation in `web/app/` provides an opt-in manager for the existing Telegram chat UI on browser TDWeb and the desktop Tauri WebView. The worker is executed only upon explicit user action. **Worker isolation is not a general-purpose OS/kernel sandbox**. Browser and WebView capability tests are required, and native Flutter Android/iOS have a **separate Dart isolate implementation** with its own security gates. This WebView Worker is not the native engine; see [SIGNED_WASM_MOBILE.md](SIGNED_WASM_MOBILE.md). exDesktop `.plugin`, `.elyx`, `.eaf`, Python, arbitrary JS, native libraries and payment/Premium bypasses are not loaded. `.plugin`, `.elyx` and `.eaf` are not stored.

This is a different execution surface from `scripts/signed_wasm_runtime.mjs`: the latter launches a Node child process on desktop. The UI now uses a first-party Web Worker and browser WebCrypto, so the UI does **not** depend on a separately installed Node runtime.

## Import and first execution

1. Create a WASM binary conforming to the pure text ABI from [SIGNED_WASM_PLUGINS.md](SIGNED_WASM_PLUGINS.md). The sample `examples/identity-transform.wat` needs compilation to `.wasm`. The package's `platforms` array **must include `"web"`** for browser/Tauri WebView use. A desktop Node runner requires its actual Windows/macOS/Linux platform entry instead.
2. Sign the WASM payload with `node scripts/sign_wasm_plugin.mjs` and an **offline** Ed25519 publisher key. Never publish a publisher private key. Obtain the publisher's SPKI DER public key in base64.
3. Open the authorized Telegram chat, expand **🧩 Изпълними подписани WASM плъгини** in the sidebar. Select the signed manifest `.json`, the matching `.wasm` and paste the publisher's SPKI base64 public key.
4. Accept the **separate** trust-signer and `text.transform_local` checkboxes. The application checks schema, platform/host version, exact payload SHA-256, Ed25519 signature and bytecode memory limits. The final confirmation shows the SHA-256 fingerprint of the publisher's public key. **Compare that fingerprint to an independent trusted source.** Anyone can make an Ed25519 key pair; a valid signature alone cannot prove real-world publisher identity.
5. Click **▶ Изпълни върху текста**. Only the current editor text (max 1024 UTF-8 bytes) reaches a fresh Worker, never the entire chat history. The result appears in a review textarea. Click **Вмъкни след преглед** to place that string into the composer; only the normal Telegram **Изпрати** button can send.
6. Click **Отнеми разрешението**, **Блокирай издателя**, or **Премахни** to stop an active Worker and forbid later runs. Switching a conversation cancels outstanding tasks and invalidates previews. Logout/account change removes all installed packages, signer trust, approvals and results.

## Security properties and limitations

- Execution is **memory-only**, per page/Telegram session. No signer trust or grants are written to localStorage, IndexedDB, OS storage or application database; refresh/restart requires explicit re-approval. This is intentionally inconvenient, because permissions that quietly outlive a logout are a terrible idea.
- Only `wasm_pure`/`text.transform_local`, zero WASM imports (including WASI), two exports (`memory` and `transform`), at most 64 KiB binary and 16 declared WASM pages (1 MiB linear memory).
- The Worker receives **only WASM bytes and the explicitly submitted draft**. It has no injected TDLib, Telegram session, key, database, DOM or filesystem handles. OS/engine vulnerabilities still require independent testing and security updates.
- Strict input size (1024 UTF-8 bytes) and output size (4096 bytes); default 1500 ms deadline, max 5000 ms. A timed-out, revoked or session-switched Worker is terminated.
- No auto-execution after install; no automatic Telegram send; no HTML rendering of plugin output. Reopening the app requires new consent.
- Unsigned packages and unknown execution kinds are blocked. App Store/Android native support, remote signer-revocation feeds, audited publisher identity, signed update channel and physical-device assurance are **not** delivered.
- Tauri CSP permits bounded WebAssembly compilation with `'wasm-unsafe-eval'` and restricts Workers to the app's own origin. TDWeb browser hosting must be trusted HTTPS or localhost, never a shared untrusted page.
- Mobile Safari support depends on the WebCrypto Ed25519/WebAssembly/Worker implementation and is not yet guaranteed. A browser running on iPhone is not the same as the native Flutter iOS app.

## Acceptance tests

```sh
node --test tests/plugin_security.test.mjs tests/signed_wasm_runtime.test.mjs tests/signed_wasm_web.test.mjs
node --check web/app/signed_wasm_extensions.js
node --check web/app/signed_wasm_worker.js
node --check web/app/signed_plugins_ui.js
```

The browser GitHub Actions workflow builds the full TDWeb bundle and exercises the **real** signed in-browser install, WASM execution, preview, insertion and permission revocation via Chromium automation. An independent security review and physical-device tests remain release gates.
