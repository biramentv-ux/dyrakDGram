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
