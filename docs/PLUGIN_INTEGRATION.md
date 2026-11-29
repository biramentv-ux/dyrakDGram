# Cross-platform plugin integration truth and security contract

The original 105-plugin catalogue is a **historical product proposal**, not code that runs on Windows, macOS, Linux, Android or iOS. See the machine-readable [105-entry audit](../shared/plugins/legacy_catalog.json). Two utility entries were never named in the original list; they are clearly labeled unspecified rather than invented as finished features.

## Currently supported surfaces

**The applications support restrictive JSON data-only message templates (schema v1), plus an optional signed, zero-import WASM text-transform manager in the browser and desktop Tauri WebView UI.** That UI uses WebCrypto, session-only consent and dedicated killable Workers; it does not give packages TDLib privileges and is not a certified OS sandbox. The desktop Node child-process reference runtime remains a distinct implementation. **Flutter native Android/iOS now have an optional separate signed `wasm_pure` / `text.transform_local` Dart isolate implementation**, still awaiting independent review and device evidence. See [SIGNED_WASM_MOBILE.md](SIGNED_WASM_MOBILE.md), [SIGNED_WASM_WEBVIEW.md](SIGNED_WASM_WEBVIEW.md) and [SIGNED_WASM_PLUGINS.md](SIGNED_WASM_PLUGINS.md). The desktop app has an OS-owned import picker and an isolated, per-desktop-profile Rust validator/store. Mobile now has the same schema in source, using the OS picker, app-private files isolated by production/test Telegram environment, with explicit insertion into the composer. Real-device verification remains outstanding. Neither platform executes third-party JavaScript, Python, Rust plugins or network imports. The plugin has **no Telegram send capability**: the user must review and press Send.

### Runtime trust boundaries

- Manifests must fit 32 KiB; max 32 installed, max 24 templates per manifest. Strict exact keys, lowercase-kebab IDs, unique IDs, printable labels, 4096-character text.
- Imported data never receives TDLib authentication tokens, crypto keys or raw decrypted chat databases.
- Unrecognized script, hook, permission, command, and URL fields are rejected.
- Each import requires a native OS picker and a foreground user action. The currently selected account/environment must not change while a picker is open.
- Enable/disable is per profile/environment; disabled templates disappear from composer, but their inert source files can be retained.
- No auto-send, auto-post, arbitrary file paths from rendered frontend, arbitrary native FFI, Python execution, remote model downloading, or background automation.
- The names `FakePaymentInterceptorPlugin`, `MK_FuckPaymentsPlugin`, `UnlockStarsContentPlugin`, `LocalTelegramPremiumPlugin` are **disabled archival examples** and cannot alter Telegram server entitlements. `SpotyDown` is not a validated licensed Spotify downloader. `NSFWImageGenerator` is an unreviewed separate prototype, **not** a mobile plugin.
- Expanding executable extensions to the application UIs requires per-capability prompts, verified platform sandbox boundaries, reviewed updates, revocation and independent penetration testing. The new Node-only WASM subprocess runner meets only a narrow portion of this milestone and is not yet an OS-certified sandbox. Source-only mock tests cannot certify this.

## 100% acceptance criteria

Each catalogue entry requires a real implemented cross-platform capability, platform-specific unit/integration tests and evidence on physical devices for Android and iOS. For incompatible or unlawful semantics, replace the idea with a **lawful alternative** and document explicit scope, not a fake success. The catalogue defaults to `not_integrated`, and the safe template subset only changes to implemented when CI and device tests prove it. A successful source build is not 100% feature parity.

## Schema conformance suite

The same JSON fixture vectors in `shared/plugins/test_vectors.json` are parsed by Rust and Dart tests. Both runtimes must accept the valid manifests and reject the invalid ones. Execute `cargo test -p dyrak-dgram`, `node --test web/app/app.test.mjs`, `cd mobile && flutter test`. These are source/logic checks, **not** device security certification.

## Mobile account isolation hardening

The mobile data-only runtime requires a successful tagged TDLib `getMe` response before enabling import. The app-private storage key is both the production/test environment **and the verified numeric Telegram account ID**, preventing a later login on the same phone from reading prior users' templates. The iOS app marks the extensions directory excluded from cloud backup. Legacy pre-account data is not silently migrated to a newly authenticated account. This is source/CI security hardening; actual device access-control tests are still required.

## Built-in Stars security lab (not a payment bypass)

A first-party **offline-only** Stars state-machine QA tool is available in both desktop and mobile app source. It simulates pre-checkout, a local client success indicator and genuine-receipt-only fulfillment *inside the lab*, with replay and mismatch tests. It has no TDLib/Telegram payment API access. The historical fake payment/Premium/Stars plugin ideas remain unimplemented and blocked. See [STARS_PAYMENT_SECURITY_LAB.md](STARS_PAYMENT_SECURITY_LAB.md).

## exDesktop .plugin / .elyx / .eaf inspection (read-only)

The app now provides a **native OS picker, metadata validation, SHA-256 digest, account-scoped inert quarantine listing and deletion** for the real exDesktop formats. This is NOT a loader: Python code and Elyx/EAF hooks never execute. The implementation must not be counted as complete plugin-format parity. Details: [EXDESKTOP_FORMAT_QUARANTINE.md](EXDESKTOP_FORMAT_QUARANTINE.md).
