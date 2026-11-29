# dyrakDGram

**Telegram Desktop client built with Rust, Tauri v1 and the official TDLib API.**

> **Development / Alpha 0.5.0-alpha.1.** This branch is not a completed Telegram Desktop replacement. It builds in CI but has not yet passed a native TDLib end-to-end login test or a security review. Please use a dedicated test account until the production release gates are met.

[🌐 Open live dyrakDGram Web alpha](https://dyrakdgram-web-alpha.vercel.app/) · [Ghost Mode and in-session deleted/edit text journal](docs/GHOST_MODE.md) · [Public browser alpha: isolated HTTPS deployment](docs/PUBLIC_WEB_ALPHA.md) · [Browser TDWeb alpha setup](docs/BROWSER_APP.md) · [Omnibus v0.5.0-alpha.1 release notes](docs/RELEASE_050_ALPHA1.md) · [Alpha releases](https://github.com/biramentv-ux/dyrakDGram/releases) · [Release instructions](docs/RELEASE_ALPHA.md) · [Technical guide](docs/TELEGRAM_CLIENT.md) · [Native TDLib installation](docs/NATIVE_TDLIB.md) · [Delivery roadmap](docs/ROADMAP.md) · [Test plan](docs/TEST_PLAN.md) · [Controlled native TDLib E2E](docs/CONTROLLED_E2E.md) · [Security boundaries](docs/SECURITY_MODEL.md)

## Implemented

- Real desktop app entry point with Tauri window, Rust service and TDLib C-JSON bridge.
- Bulgarian-language sign-in workflow for API credentials, phone, confirmation code, two-factor password, email verification and new user registration. Official Telegram test DC selection uses isolated native database and encryption salt.
- Chat list, local title filtering, opt-in Telegram server search among already known chats, unread counters and TDLib updates.
- **Source implementation:** global Telegram message search (server API `searchMessages`, opaque cursor paging, 2–200 character limits, no global Secret Chat indexing) in Tauri desktop, TDWeb browser and Flutter mobile. Native apps can search Secret Chats locally through `searchSecretMessages`. Real-account E2E acceptance is pending.
- Standard emoji reaction controls with TDLib add/remove and live count updates. Message forwarding to another loaded chat through official TDLib forwardMessages (requires server permission).
- Text chat history with earlier-page loading, chat search, replies, editing and deletion, TDLib message send and delivery/failure updates (not yet native E2E validated).
- File download requests for documents, photos, video and audio; completed download paths are displayed. Document, photo, video, audio and GIF sending use an OS-owned file picker; native TDLib E2E delivery is not yet validated. Media playback and rich previews are not implemented.
- Local TDLib database key derived from a user-provided passphrase using Argon2 and a per-installation random salt. The passphrase is never saved by this application.
- Explicitly selectable local Telegram **profiles** (maximum 16), using independent TDLib databases and per-profile salts. Switching requires a full process relaunch; only one account is active at a time. The existing primary profile retains its data directory. Neither account passwords nor API hashes are saved to the profile index.
- Data-only local JSON message-template extensions, imported through the OS picker and inserted into the composer only after explicit user choice. No plugin code is executed, no automatic sends; see [extension schema and restrictions](docs/DATA_ONLY_EXTENSIONS.md).
- Automated Rust and frontend behavior tests on Linux, Windows and macOS. These checks mock network events and **do not prove Telegram network connectivity**.
- Script to stage **trusted official** TDLib binaries and produce a Windows NSIS installer. Native binaries are not distributed in this repository.
- **Source implementation:** safe Spotify content link sharing on desktop/TDWeb and Flutter: accept canonical `open.spotify.com` HTTPS content URLs, drop tracking parameters, insert into drafts only. No Spotify account access, streaming, scraping or downloads.
- **Source implementation:** opt-in native Secret Chat creation from an existing private contact in desktop and Flutter Android/iOS. Desktop TDLib secret-chat database support is enabled; browser TDWeb intentionally keeps Secret Chats off. Only official Secret Chat conversations offer E2EE, not ordinary Telegram cloud chats.

## Not yet implemented or validated

Real-account login and message exchange in a controlled TDLib environment; signed/reproducible installers with verified native dependencies; independent security audit, native session storage and access-control verification; **simultaneous multi-account TDLib connections and per-account background OS notifications**; Secret Chat handshake and recovery on physical devices; **live E2E validation** of global/secret-chat message search; voice/video calls; complete media receive playback and preview; OS notifications; localization device verification (BG/EN/RU packs exist); **general sandboxed plugin SDK**; 105 individually finished and audited plugins (historical inventory is not implementation); signed auto-updates and licensed Spotify integration. See [feature delivery gates](docs/FEATURE_DELIVERY_GATES.md).

**Original README claims that Telegram Premium or Telegram Stars can be unlocked locally and payment checks bypassed are not supported.** Those old illustrative sources are disabled and do not change server-side Telegram subscriptions or purchases. Similarly, end-to-end encryption is *not* provided for every Telegram chat; only officially supported Telegram Secret Chats can offer that property.

## Run in development

1. Install Rust stable and the Tauri v1 platform prerequisites; on Windows install WebView2.
2. Build/install the **official TDLib** and expose tdjson.dll / libtdjson.so / libtdjson.dylib. Set DYRAKDGRAM_TDLIB_LIBRARY to its absolute path or stage the binary under src-tauri/resources/tdlib.
3. Obtain your own Telegram api_id and api_hash at https://my.telegram.org. Never commit or share them.
4. Run from the repository root: cargo run -p dyrak-dgram.
5. In the app, enter API credentials, a unique database passphrase of at least 12 characters, and complete official Telegram sign-in.

**If you lose the database passphrase, you cannot decrypt the local TDLib data.** The app does not store the passphrase or the API credentials.

### Automated checks

Run: cargo check --workspace, cargo test --workspace, node --check web/app/app.js, and node --test web/app/app.test.mjs.

The PR CI also runs Python unit tests for a native TDLib smoke-test parser. The script scripts/tdlib_native_smoke.py can be executed separately with a trusted official native TDLib library to verify loading and getAuthorizationState without account credentials. The PR CI runs these checks on Windows, Linux and macOS. Native TDLib is **not bundled in these CI checks**. An independent interactive native TDLib delivery probe is available at `scripts/tdlib_e2e.py`, with separate test accounts and no credentials in logs. See [controlled E2E instructions](docs/CONTROLLED_E2E.md). Its existence does **not** mean that real accounts have passed.

### Windows package

Build and audit official TDLib x64 first, then stage it and build an NSIS installer using scripts/Package-Windows.ps1. Optional real Authenticode signing/verification requires a valid local certificate and trusted TDLib SHA256 (see [Windows signing procedure](docs/SIGNED_WINDOWS.md)); no signed installer ships in the generic Alpha ZIP release. See [native dependency instructions](docs/NATIVE_TDLIB.md). No release should be advertised as ready before a full package smoke test.

## Documentation and historical design

The previous 105-plugin feature list is preserved as a **product idea archive**, not a specification of completed functionality: [original feature vision](docs/LEGACY_FEATURE_IDEAS.md).

## License

MIT for the repository's own code. Redistributed native libraries retain their own licenses and must include the appropriate notices. This is an independent project, not an official Telegram app.

## Developer preview release

GitHub Actions prepares **v0.5.0-alpha.1** with six developer packages (Windows, macOS, Linux, Web TDWeb, Android debug APK and unsigned iOS app archive) from **exactly one verified main SHA** only after green Desktop, Mobile, Browser and CodeQL workflows. All files receive SHA256SUMS and a machine-readable release manifest. Desktop executables require a trusted separately supplied native TDLib library; Android and iOS developer packages deliberately **do not include native TDLib** and cannot be advertised as working Telegram clients. No archive is a production-signed installer. Read [release limitations](docs/RELEASE_050_ALPHA1.md).

## Verified native TDLib integration path (in progress)

The published `v0.5.0-alpha.1` is still a six-platform **developer preview**, not a native-TDLib-bundled/signed production release. New `scripts/build_official_tdlib_linux.sh` and the gated `native-tdlib-linux.yml` workflow compile official source-pinned TDLib on Linux x64, verify both TDLib JSON C ABIs and perform a **real native `getAuthorizationState` smoke test**, then build a local developer archive with the library and Linux GUI. This is not a real-account login. Android now has `scripts/stage_android_tdlib.py` for independently SHA256-allowlisted JNI binaries, full ELF/symbol/dependency checks and separate, explicit staging into a generated Flutter scaffold. There are still **no approved Android native libraries, signed IPA, or physical-device E2E receipts** in the default release. See [native integration gates and instructions](docs/NATIVE_TDLIB_INTEGRATION.md).

## Android and iOS (new engineering preview)

A separate [Flutter mobile source application](mobile/README.md) now provides Android/iOS UI, a worker-isolate bridge to the **official native TDLib JSON API**, login inputs, chat listing and text messaging code paths. Its CI tests use a mocked TDLib transport. **The v0.5.0-alpha.1 developer preview includes a debug Android APK and an unsigned iOS .app ZIP, not a distributable signed IPA.** Neither mobile package has the native TDLib binary and neither represents a functional Telegram app ready for real accounts. Automated source/mock tests and compilation have passed, but native TDLib, controlled on-device delivery tests, security review and production signing are required. See [mobile release criteria](docs/MOBILE_RELEASE.md) and [mobile CI](.github/workflows/mobile.yml).

## 🌐 BG / EN / RU language packs (desktop, browser and mobile)

The interface now has **Bulgarian, English and Russian** offline language packs for Windows/macOS/Linux Tauri, TDWeb and Flutter Android/iOS. Choose the language with the 🌐 selector in the WebView/browser header or the native mobile app bar; selection is persisted locally with an OS-language fallback. **395 reviewed app-owned UI strings per locale**, including authentication, security consent, WASM plugin controls, chat management and Stars security warnings, share one source catalogue: `shared/i18n/catalog.json`. Browser UI translation intentionally excludes Telegram message text, chat titles, user drafts and imported plugin metadata. CI checks exact translation parity, static HTML accessibility labels and real Chromium locale switching. Third-party Telegram and OS diagnostics may still use their own language; physical-device accessibility testing is outstanding. See [language packs and contribution instructions](docs/LOCALIZATION.md).

## Cross-platform plugin integration status

The original 105 plugin names are audited in [the explicit platform catalogue](shared/plugins/legacy_catalog.json) and [plugin integration security contract](docs/PLUGIN_INTEGRATION.md). **105 working plugins are not shipped.** Data-only manual-insertion templates and explicitly consented **signed zero-import `wasm_pure`/`text.transform_local`** transforms are the narrow implemented extension types across desktop WebView, TDWeb and Flutter Android/iOS (separate per-platform runtimes); no legacy Premium/Stars bypass or unofficial Spotify downloader is enabled. Neither WASM Worker nor Flutter isolate has passed a third-party OS sandbox audit. Platform-specific source, native-device and security checks are required before any feature can be advertised as 100% working.

## AyuGram / exDesktop-inspired independent development

The source contains initial **session-only** streamer UI redaction, unread-only chat filtering, Unicode composer counter and opt-in send confirmation on desktop and Flutter. These do not equal complete upstream feature parity or OS-level recording protection. All 64 non-duplicated upstream-inspired product capabilities, platform evidence and GPL/MIT boundaries are tracked in [the integration inventory](docs/AYUGRAM_EXDESKTOP_INTEGRATION.md).

## 📱 Telegram login by QR code (browser source increment)

The web TDWeb client now offers **📱 Вход с QR код** at the phone-login
stage after configuring your own Telegram API ID and hash. It asks official
TDLib to issue `tg://login?token=…`, renders a scannable QR code **locally**
using pinned MIT `qrcode-generator`, and refreshes the image whenever TDLib
rotates the link. Open Telegram on a **previously authorized phone** →
Settings → Devices → Link Desktop Device, scan and approve. The QR token is
never sent to a QR image service, logged, inserted into a link or saved in
browser storage; its canvas is wiped on authorization changes.

**Release gate:** source and mock/browser tests are not proof of a live
Telegram-account login. Test real account confirmation, token expiration,
2FA, log-out and session revocation with consenting users before calling
this a production-ready authentication flow. See
[QR login and browser setup](docs/BROWSER_APP.md).

## 🌐 Browser app (TDLib in WebAssembly)

The same conversation UI can be packaged as a static **browser app** using the official MIT-licensed `tdweb` wrapper. It needs HTTPS (or localhost), users' own Telegram API credentials and Telegram login; no dyrakDGram server stores or relays their messages. The web mode uses a separate ephemeral browser TDLib instance, supports only the narrow signed zero-import WASM text-transform Worker after opt-in, and excludes native desktop pickers, general-purpose executable plugins and multi-profile switching. It is **not** claimed browser production-ready without network, device and dependency review.

See [setup and browser security boundaries](docs/BROWSER_APP.md) and the [safe GitHub Pages deployment procedure for the requested project URL](docs/GITHUB_PAGES_DEPLOY.md). The exact Pages URL is **not confirmed live** until a CI-gated GitHub Pages deployment and public-origin smoke check succeed. The GitHub Pages API check currently reports **`build_type=workflow` and no active custom domain**, so an exact-main green CI can trigger an automatic deployment without DNS changes; the source `CNAME` remains untouched. Static Pages cannot perform native Tauri IPC; the browser bundle includes TDWeb Worker/WASM assets and must not be replaced with `web/app/index.html` alone.

## exDesktop .plugin / .elyx / .eaf package inspection

The desktop and mobile source now support **user-initiated format inspection and per-account SHA-256 quarantine** of these real third-party packages. **They are never executed.** This is not a Python plugin runtime, native sandbox, or exDesktop-compatible hook system. See [format/quarantine integration and limits](docs/EXDESKTOP_FORMAT_QUARANTINE.md).
