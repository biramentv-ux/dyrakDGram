# dyrakDGram in a web browser (TDWeb alpha)

**Status:** Public HTTPS alpha deployed at **https://dyrakdgram-web-alpha.vercel.app/**. Externally verified in real Chromium: TDWeb WASM starts to Telegram authorization setup and BG/EN/RU language switching works. **Not a production-certified browser release; no completed sign-in/chat test with a real Telegram account or iPhone Safari has been claimed.** GitHub Pages and dyrakarmy.eu were not modified.

## Architecture

The browser mode reuses the actual chat interface from `web/app/`, loaded from `browser_bootstrap.js`. It creates TDWeb's official `TdClient` in a WebAssembly Web Worker on the current browser origin. The independent `browser_runtime.js` implements a narrow subset of the app's native IPC commands, routing user-authorized TDLib methods directly to the worker and forwarding genuine Telegram updates and results to the existing UI.

**There is no dyrakDGram login backend, reverse proxy or server-side storage of Telegram sessions, passwords, messages or payment information.** The only network communication required for messaging is TDWeb itself communicating with Telegram's endpoints. The standalone local static server serves only files on `127.0.0.1`; it never handles Telegram requests.

Official documentation: [TDLib in the browser (tdweb)](https://github.com/tdlib/td/tree/master/example/web/tdweb), [TDLib authorization](https://core.telegram.org/tdlib/getting-started).

## Local development

Requires Node.js 22+, a modern browser with WebAssembly, an internet connection for downloading dependencies and Telegram, and personal `api_id`/`api_hash` from [my.telegram.org](https://my.telegram.org).

```sh
npm install --prefix web/browser --ignore-scripts --no-audit --no-fund
node --test tests/browser_runtime.test.mjs tests/browser_build.test.mjs
node scripts/build_browser.mjs
node scripts/serve_browser.mjs
```

Open **http://127.0.0.1:8080**. A normal double-click of `index.html` over `file://` does **not** meet origin requirements. Browser use should happen on HTTPS or localhost. Enter your **own Telegram API ID and API hash** and finish Telegram's actual phone/2FA authorization in TDWeb. No successful login is invented by the application.

The build script refuses to produce a publishable bundle when TDWeb's `tdweb.js` or WebAssembly artifact is missing. All TDWeb worker, JS and WASM files are copied **next to `index.html`**, because the official packaged webpack worker loader resolves worker filenames relative to the document URL. **Do not commit `node_modules` or distributable WebAssembly binaries to the source tree.**

## Public browser alpha: separate HTTPS host

**Live link:** [dyrakDGram Web alpha](https://dyrakdgram-web-alpha.vercel.app/)

Built from GitHub `main`, reviewed Ghost Mode commit `e7148253`, through an isolated
Vercel project. The full self-hosted TDWeb worker/WASM set is live, with
verified HTTP 200, correct `application/wasm`, CSP and privacy headers.
An independent public-origin Chromium smoke test passed without any account
credentials: [verified live browser check](https://github.com/biramentv-ux/dyrakDGram/actions/runs/46223988879).
Read [public release and tester precautions](PUBLIC_WEB_ALPHA.md).

Vercel now confirms this project's **GitHub connection** to
`biramentv-ux/dyrakDGram`. The Ghost Mode commit `e7148253` was published
as a production build, and the public HTTPS page, Ghost controls and
`ghost_journal.js` were independently checked. Future Git-triggered
releases still require passing CI and code review; the public beta is not
a credential-tested production Telegram application.
See [Ghost Mode, deleted text retention and limits](GHOST_MODE.md).

For the newly requested **https://biramentv-ux.github.io/dyrakDGram/** project URL, see [safe GitHub Pages staging, custom-domain protection and manual deployment steps](GITHUB_PAGES_DEPLOY.md). The Pages-ready TDWeb bundle runs at the project-site root without an `/app/` redirect, but **has not been verified live**. GitHub Pages Actions ignores source-branch `CNAME`, so the actual Settings → Pages custom-domain value is the authoritative deployment blocker.

The existing GitHub Pages `CNAME` is `dyrakarmy.eu`. The optional
[manual GitHub Pages workflow](../.github/workflows/publish-browser.yml)
**replaces the entire existing Pages website** and was deliberately not run.
Do not use it for this public browser alpha or change the existing website's
custom domain or DNS.

A static host must serve the **whole** generated `web/browser-dist/`, not
only `index.html`. TDWeb's hashed Worker JS and WASM are resolved relative
to the browser document path.

## Security and capability boundaries

- TDWeb npm package `tdweb@1.8.0` is MIT-licensed and old. This first-party frontend is original MIT code. **Review this dependency and its bundled WASM before public production use.** No AyuGram/exDesktop GPL code was copied.
- This version constructs TDWeb with `useDatabase:false` for a non-persistent TDLib chat database. TDWeb's own browser file caches/IndexedDB behavior and browser profile privacy still require audit. The **desktop database passphrase is not used or sent** in web mode. Do not assume the browser provides the desktop app's Argon2/OS key protection.
- Never log in on a shared or untrusted browser. Use browser site-data clearing or Telegram's official active sessions to revoke access if needed.
- Browser mode supports phone/code/2FA/email/registration methods supported by the TDWeb package, basic chat lists and text messaging, editing, deletion, reactions, loaded-chat search, and one-time scheduling *subject to live TDWeb and Telegram capabilities*. The UI is not considered end-to-end tested.
- **Unavailable in browser:** native OS attachment picker, general-purpose executable plugin imports (Python/native/exDesktop formats), multi-profile desktop database switching, signed native packages, guaranteed encrypted Secret Chats, call/media playback parity, local file-path download handling and OS-level screenshot prevention. A **narrow, signed, zero-import WASM text-transform Worker** can be invoked manually with session-only signer trust, capability consent and explicit preview/insertion. See [SIGNED_WASM_WEBVIEW.md](SIGNED_WASM_WEBVIEW.md). Unsupported commands fail closed instead of pretending to succeed.
- The first-party Stars Security Lab remains offline and synthetic. No forged payments or fake Premium entitlement.
- TDWeb's browser runtime is isolated to the active origin. The app does not use third-party analytics, CDNs or an automatic service worker for Telegram data.
- Safari iPhone/iPad and other physical-device performance/compatibility have **not** been verified; large WebAssembly bundles and browser storage restrictions may affect behavior.

## Release requirements

Before production, require a green [browser CI workflow](../.github/workflows/browser.yml), provenance and vulnerability review of bundled `tdweb`, browser compatibility matrix (Chrome, Firefox, Safari incl. iPhone), real controlled Telegram test account login, delivery/search behavior, authenticated logout/revocation, storage review, CSP/HTTPS review, and owner-approved Pages publishing. Exact-main SHA review and signed native QA remain separate gates.

## Headless browser startup verification

The CI build additionally runs **real Chromium** against the packaged static app (no Telegram credentials) and requires TDWeb's actual WASM worker to advance to `authorizationStateWaitTdlibParameters`. It checks that the browser UI is not a static fake, native-only controls are hidden, and no JavaScript page errors occur. This is **not** a live Telegram login or end-to-end message test.

## Sixth target tracked in the canonical feature ledger

`shared/community_feature_matrix.json` now records **web** separately from Windows/macOS/Linux/Android/iOS for all 64 feature IDs, with zero browser-device verification. Browser publishing is blocked in the source release gate without exact commit, audited TDWeb binary, audited HTTPS origin, controlled Chrome/Firefox/iPhone Safari Telegram login/logout and an independent approval. Successful static build is necessary but **not sufficient** for release approval. The new browser CI workflow runs on every main push so exact-SHA release verification has a browser result.
