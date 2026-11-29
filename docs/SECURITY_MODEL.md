# dyrakDGram security boundary and release blockers

**Security review state: engineering controls exist but no independent security audit has been completed.** A green CodeQL run is helpful, but it is not a certificate of safety.

## Trust boundaries

- web/app/ is a local Tauri renderer. Telegram data is rendered as text, not interpreted as arbitrary HTML. Its IPC is exposed only through explicitly registered Rust commands.
- src-tauri/src/tdlib.rs contains native C FFI; it dynamically loads official tdjson.dll, libtdjson.so, or libtdjson.dylib. DLL search paths and DYRAKDGRAM_TDLIB_LIBRARY are powerful native code execution boundaries. Only trusted TDLib builds are acceptable.
- Browser QR authorization tokens are secret, short-lived TDLib-generated
  `tg://login?token=...` values. The browser displays them using locally
  hosted, pinned MIT QR code generation without external QR APIs, token
  logs, DOM text/URL attributes or persistence. A new Telegram state
  redraws the QR only from official updates; other states erase its canvas.
  Scanning requires the user's explicit approval from their already
  authenticated Telegram device. This is **not** proof of live login until
  independently tested with consenting Telegram accounts.
- Official native desktop TDLib Secret Chats are enabled in the TDLib configuration; Flutter also enables them. The browser TDWeb client explicitly disables Secret Chats. **Only** Secret Chat conversations can offer Telegram E2EE. Native creation and search need physical-device E2E/key-verification tests.
- Global TDLib cloud message search is opt-in, limits query length and cursors, and excludes Secret Chats. Client-only result lists and cursors reset on logout, privacy masking and account change. Spotify draft sharing accepts only public HTTPS `open.spotify.com` links without accessing Spotify credentials or media.
- Each local account profile has a random, opaque identifier and isolated TDLib SQLite, files, and Argon2 salt. The original primary profile keeps its legacy path, and the Telegram test DC uses another directory.
- Switching profiles forces a process relaunch and rejects outgoing requests from the previously launched TDLib worker. UI state and late events from the previous account are cleared/ignored. **Only one TDLib account is online in each process.**
- The profile registry stores only profile IDs, labels and selected profile. It never stores Telegram phone numbers, API secrets, passwords, encryption keys, or message contents.
- TDLib database credentials are prompted again after restart. A lost passphrase prevents recovering old encrypted local TDLib data. There is no automatic account cloud backup.

## Protections implemented in this increment

- Maximum 16 profile entries, opaque 128-bit random IDs, strict validation of IDs/names, and no user-controlled filesystem path segment for an account.
- Atomic profile index replacement, restricted file creation on Unix, and rejection of symlinked profile target directories.
- Native worker guards prevent a selected-profile mismatch from sending further IPC requests.
- A controlled two-account TDLib test tool never prints authentication secrets or message text; isolated test DC is the default.
- Rust/JS tests exercise the registry, traversal denial, authentication mapping and logout/profile-switch data isolation.

## Required before stable release

1. Reproducible packaging from **reviewed official TDLib native binaries** with pinned provenance and SBOM; OS-specific signed installers and macOS notarization with owner's signing credentials.
2. Independent, qualified security review of FFI lifetime safety, Tauri protocol/CSP, dynamic library search paths, platform ACLs, key handling, profile switching and backups.
3. Authenticated Telegram GUI E2E tests with two controlled accounts, including failed login, wrong passphrase, network drops, old-session event injection, media file boundary cases and protected-content chats.
4. Data-only JSON template extensions are kept in each profile's private data root; stale import callbacks are denied after account changes. The browser and Tauri WebView now also expose a signed, strictly zero-import WASM text-transform Worker with explicit session-only signer/capability approval and manual preview/insertion. This Worker is **not an OS-process sandbox or a general plugin SDK**, and native Flutter Android/iOS now have a separate signed pure-WASM Dart isolate implementation, but physical device sandbox verification and independent security review remain pending. Legacy Premium, Stars and fake purchase example code remains disabled.
5. Proper VoIP stack with authenticated media encryption, device controls, permission prompts and call cancellation. Adding a call button without this stack does not constitute working calls.
6. On Windows/macOS check OS relaunch behavior, upgrades, multiple app instances and signing/SmartScreen/Gatekeeper behavior on a clean physical device.

## Disclosures

This work is an independent Telegram client, not an officially audited Telegram app. TDLib network sessions are distinct from Telegram Secret Chats' end-to-end cryptography. Production releases must never claim server-side Premium or Stars entitlement changes from client-side code.
