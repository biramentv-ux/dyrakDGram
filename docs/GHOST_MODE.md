# Ghost Mode, encrypted text archive, Stories and Presence

**Status (2026-11-29): source implementation, not a certified privacy product.**
Original project code for Windows/macOS/Linux (Tauri), TDWeb browser and
Flutter Android/iOS. No GPL source has been copied from AyuGram/exDesktop.

## Real Ghost controls

- **Ghost Mode:** suppresses this client's explicit `viewMessages` calls and
  outgoing `sendChatAction` typing. In desktop/browser there are no outgoing
  typing actions in the renderer to begin with. The read toggle is independent.
- **Presence:** separate user-initiated controls send official
  `setOption(name="online",value=optionValueBoolean(false/true))`. The
  Tauri/TDWeb IPC allowlists reject other option names, arbitrary values or
  extra fields. This is **not** an invisibility guarantee. Telegram's server,
  other sessions, activity in chats and privacy settings may still show
  activity. UI says *requested*, not *confirmed hidden*.
- **Stories:** explicit `activateStoryStealthMode` action supported by the
  official TDLib API **only for Telegram Premium**. The server decides whether
  it succeeds. This client does not add a story viewer, intercept
  `openStory`, forge view reports or bypass Telegram Premium restrictions.
  No invisible free-account story viewing is claimed.

Relevant official references:

- <https://core.telegram.org/tdlib/options> (writable `online` option)
- <https://core.telegram.org/tdlib/docs/classtd_1_1td__api_1_1activate_story_stealth_mode.html>
  (Premium story stealth activation)

## Existing session journal (unchanged privacy default)

**Off by default.** When enabled, maintains up to 200 text snapshots for
24 hours in RAM. `updateMessageContent` records the previous loaded text;
`updateDeleteMessages` only records known text for *permanent* deletions,
never `from_cache` evictions. No deleted-before-delivery recovery.
Opt-out, logout, profile switch or shutdown purges session memory.

Secret chats, protected-content chats (`has_protected_content`),
`can_be_saved=false`, TTL/self-destructing or secret messages, non-text
content and texts longer than 4096 Unicode characters are excluded.
Protection updates immediately clear retained session chat texts.

## Optional persistent encrypted archive

This is **separate** from the RAM toggle, **off/locked by default**.

- The user must explicitly create/unlock the vault with at least 12 characters.
  The passphrase is not stored. Closing, logging out or changing account
  locks the vault and erases its decrypted in-process records. It can be
  unlocked again later with the same passphrase.
- Vaults bind to the authenticated account identity returned by `getMe`,
  never to an editable display name. No storage is created before that
  identity and explicit passphrase exist.
- Web/Tauri renderer: locally persisted IndexedDB ciphertext.
  Flutter Android/iOS: locally persisted app-sandbox file, per-account
  filename derived from SHA-256 of the Telegram user ID. iOS attempts to
  exclude the vault directory from backup through the existing native
  security channel **before** creating the file; failure blocks unlock.
- AES-256-GCM authenticated encryption, PBKDF2-HMAC-SHA256 with 310,000
  iterations and unique random 128-bit salt per vault, unique random 96-bit
  nonce per write, AAD binding to account ID and format version. Only
  authenticated ciphertext and crypto metadata are written to disk.
- Maximum **500 text snapshots and 30 days**, pruned on append and unlock.
  Manual **Delete archived texts** clears the encrypted records while
  retaining the unlocked vault. **Lock** removes keys from application state
  without erasing encrypted data.
- Only eligible loaded text from the Ghost journal enters the encrypted vault.
  No media, user credentials, downloads, HTML injection, telemetry upload,
  background server retention, built-in export or cloud synchronization.
- Protected-content updates purge that chat from an **unlocked** vault.
  **Known limitation:** if the vault is locked when a previously eligible
  chat becomes protected, the client cannot decrypt and selectively erase
  that chat's older entries. Release policy must resolve this with independent
  privacy review before shipping as a certified permanent anti-recall tool.
- Browser private mode, storage eviction, OS backup settings and loss of the
  passphrase may make data unavailable. Encryption at rest does not protect
  against malicious code running while the vault is unlocked, screenshots,
  malware with user privileges, or device compromise.

**Consent warning:** retaining deleted/edited messages may conflict with
other people's expectations of deletion and local privacy laws. Explicit
user consent to activate retention does not grant permission to circumvent
Telegram's server access restrictions or other users' protected content.

## Verification and release gates

Automated source tests:
- `node --test tests/encrypted_ghost_archive.test.mjs tests/ghost_journal.test.mjs`
- `node --test tests/browser_runtime.test.mjs web/app/app.test.mjs`
- `cd mobile && flutter test test/encrypted_ghost_vault_test.dart test/telegram_controller_test.dart`
- `cd mobile && flutter analyze`
- `python3 scripts/generate_i18n.py --check`
- Full desktop Rust checks, mobile source checks, Chromium TDWeb build and
  browser smoke tests on the exact PR and main commit.

**Still required:** independent cryptographic/privacy review (including
backup behavior, protection-after-lock and on-device key erasure), deliberate
wrong-passphrase/restart/quota tests on real Android/iOS/desktop browsers,
Premium story tests on an owned Test DC account, presence comparison with a
second controlled account, signed production packages, and reviewed live
deployment. Automated CI is not evidence of physical-device verification.

This branch **does not deploy** to the public website, update DNS, issue
signed releases, or claim full AyuGram/exDesktop parity.
