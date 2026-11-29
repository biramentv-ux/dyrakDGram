# Test and release validation plan

## Automated tests in GitHub Actions
Run JavaScript syntax, VM mocked TDLib event tests, Cargo check and Cargo unit tests across Windows/macOS/Linux. These tests are *not* proof of real Telegram connectivity.

## TDLib ABI-only local smoke test
Before trying login, run python scripts/tdlib_native_smoke.py --library ABSOLUTE_PATH_TO_TDLIB with an independently verified official TDLib native library. The script prints only the library basename, SHA256 and authorization state. This confirms the native ABI can respond without any account credentials; it does not prove network connectivity.

## Native TDLib smoke test (manual, controlled)
1. On a Windows 11 x64 test machine, build or verify the native TDLib library, check its SHA256, and run with DYRAKDGRAM_TDLIB_LIBRARY.
2. Confirm the app sees authorizationStateWaitTdlibParameters after TDLib initializes.
3. Use an independent Telegram API ID/hash from my.telegram.org; choose a new 12+ character database passphrase.
4. Use a dedicated test account and confirm phone, code, 2FA and new registration forms where appropriate. Never send codes/keys to support channels.
5. Confirm loading chat list, opening a chat, retrieving 40 messages, scrolling to earlier history, new message arrival and cross-chat isolation.
6. Send text to another controlled account, verify confirmation/updateMessageSendSucceeded, and test invalid content/failure paths.
7. Receive a document and download it; verify the file path and checksums, and that the UI cannot execute file content as HTML.
8. Disconnect/reconnect, close/reopen app and verify profile unlock with correct passphrase; wrong passphrase must not unlock.
9. Sign out and verify no previous-account conversations remain in the UI.
10. Run >24-hour soak and memory/CPU baseline tests before considering stable release.

## Release blocking criteria
- Green CI for the exact shipped commit on Windows, macOS and Linux.
- A real native TDLib smoke test, documented by date and environment.
- Platform-specific signed builds, known-source libraries, license compliance and security review.
- No claimed 105 plugins, premium unlock, downloader or encryption feature without implementation-specific evidence.


## Telegram test data centers (development only)

For integration testing, select the **Telegram test network** in the API configuration form. It maps directly to TDLib's official use_test_dc=true option, which uses Telegram's separated test environment. Production login remains the default option.

- Test data is stored separately under app data/telegram-test-dc/, including its own database encryption salt, TDLib SQLite files and downloads. Existing production app-data/tdlib and app-data/database.salt are not moved or reused.
- Use your own Telegram api_id/api_hash and follow Telegram's official test-account instructions: https://core.telegram.org/api/auth#test-accounts .
- Never send sensitive personal information to test accounts. Telegram warns that test-server content can be periodically wiped and test phone codes are intentionally predictable.
- First run scripts/tdlib_native_smoke.py with an independently trusted official TDLib binary. Then perform a controlled test-server login and send messages only between test accounts.
- Finally, validate separately against production Telegram servers after the test DC suite passes. Neither native-smoke nor mocked UI tests establish E2E correctness.

## Additional UI and native-action test matrix (unverified with real Telegram servers)

- Rust tests verify addMessageReaction, removeMessageReaction and forwardMessages accept only narrowly validated JSON payloads. No paid reactions or arbitrary native operations are exposed.
- JS event tests verify emoji reaction requests, server-driven reaction count updates, reaction removal, forwarding to an existing loaded destination chat, and refusal of arbitrary destination IDs.
- Document/photo/video/audio/GIF uploads are prepared from an **OS-owned native picker** rather than an untrusted JS-supplied file path. File-type extensions are screened by kind; TDLib still validates actual media content.
- React/forward/file actions can fail at the Telegram server when permissions, file formats or chat settings disallow them. UI surfaces TDLib errors; automated mocked tests cannot prove real delivery.
- For real E2E, test forwarding between separate accounts, restrictions on forwarding from protected chats, allowed/unavailable emojis, downloads after restart, oversized images, unread counters and media send results.

## Known-chat search server integration

- The user explicitly presses a button before a query is sent to Telegram; ordinary typing remains a local filter.
- The official TDLib searchChatsOnServer method searches chat titles/usernames of already known chats. It is **not** public global directory search.
- Results are correlated to the active search sequence using TDLib @extra; stale responses are ignored on every subsequent keystroke.
- Chats returned without a main-list position can be displayed and opened in the same messaging UI.
- Rust accepts only a 2-200 character query and 1-100 result limit. The UI requests 50.
- JS tests cover a server-only result and stale-response isolation; no live Telegram account test is claimed.

## Controlled native Telegram two-account delivery test (manual, not run in GitHub)

The interactive probe at scripts/tdlib_e2e.py can exercise the official TDLib JSON C API against Telegram test data centers with two controlled accounts, one sender and one receiver. See docs/CONTROLLED_E2E.md. It requires a trusted native library, separate local test account sessions, API credentials entered on the user's own computer and the recipient's numeric Telegram user ID.

CI only runs isolated Python unit tests for test-DC separation, salted local encryption keys, auth-state parsing and strict incoming-message matching. There are **no** API credentials in the repo, GitHub Secrets or CI logs. A passing sender probe proves a TDLib send confirmation only; proof of actual delivery requires a matching receiver-side update for the same marker in a different account. Even a passing probe would not by itself prove the Tauri GUI can log in and exchange messages.
