# dyrakDGram: Telegram integration status (v0.4.0-alpha.2)

## Implemented in code
- Rust/Tauri 1 desktop application and dynamically loaded native TDLib JSON C API with a dedicated worker thread.
- Bulgarian UI for configuring Telegram API credentials and local Argon2-derived database key, phone/code/2FA/email authentication and registration. Real SMS/in-app delivery channel display and TDLib-gated fallback resend are implemented in source; Telegram chooses the channel. See docs/SMS_LOGIN.md. Separate Test DC profile with independently isolated local SQLite data and salt.
- Chat list, messages, history paging, local chat-title filter, per-chat Telegram search, replies, edit and delete.
- Message send success/failure updates, draft state, read acknowledgements and controls, file download and native document picker.
- Up to 16 local Telegram profiles with separated TDLib databases and salts; restarting the Tauri process is required to switch. Only one TDLib account is active at once.
- Interactive native TDLib two-account send/receive test probe for trusted official binaries; never stores authorization secrets in logs. Real accounts have not yet been tested.
- Data-only validated JSON message templates with explicit user import/insert, no third-party plugin code execution, no automatic sending.
- Windows signing procedure with trusted TDLib hash and optional real publisher certificate; no signed artifact created without certificate.
- Windows, macOS and Linux mocked UI + Rust/Python automated CI tests.
- Source and **developer-preview only** release workflow, gated by CI and verified current main SHA.

## Run
1. Install Rust 1.99.1, Tauri v1 platform prerequisites and WebView2 on Windows.
2. Build official native TDLib from https://github.com/tdlib/td and set DYRAKDGRAM_TDLIB_LIBRARY to its full library file path.
3. From project root run cargo run -p dyrak-dgram, or run the corresponding platform's binary from a developer preview.
4. Use your own Telegram API ID/hash from https://my.telegram.org and a dedicated test account.
5. Use a 12+ character database passphrase and retain it securely. The application does not persist the passphrase.

## Limitations / release blockers
- No real Telegram account end-to-end login/message smoke test has been demonstrated.
- No native TDLib library included in generic releases; no signed installers or notarized application.
- Session integrity, security, local storage encryption and dependencies have not been independently audited.
- No simultaneous multi-account background sessions/notifications, Secret Chats, full multimedia playback/calls, localization or verified plugin SDK. Local profile switching is implemented but not validated E2E.
- All originally claimed 105 plugins are not implemented. Fake Premium/Stars/payment example modules are disabled.

See docs/RELEASE_ALPHA.md, docs/NATIVE_TDLIB.md, docs/CONTROLLED_E2E.md, docs/SECURITY_MODEL.md and docs/TEST_PLAN.md.
