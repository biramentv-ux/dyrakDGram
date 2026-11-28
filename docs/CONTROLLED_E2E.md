# Controlled Telegram test-DC end-to-end delivery procedure

This is a **human-operated native TDLib network test**, not a test that has already passed and not a GUI end-to-end test. Never copy API secrets, login codes, personal messages or database passphrases into an issue or CI environment.

The two probes use official td_json_client_* functions and **two different test accounts**. No accounts or credentials are bundled in the repo. The test data centers are isolated by default through TDLib use_test_dc=true.

## Before starting

1. Build and verify the **official** TDLib shared library from https://github.com/tdlib/td; check its provenance and its native dependencies.
2. Install Python 3.10+ with its standard library. Run the no-login ABI check first:
   python scripts/tdlib_native_smoke.py --library ABSOLUTE_PATH_TO_LIBTDJSON
3. Obtain your own Telegram API ID/hash from https://my.telegram.org. Use two **different controlled test accounts**. Do not use an important personal account for this test. Telegram test data can be wiped.
4. Use an independent absolute --data-dir for **each** user. The script adds test-dc/ or (only when explicitly requested) production-dc/ to the root. It never touches dyrakDGram's app-data profile directories.
5. Select a random shared marker, for example DGTEST- followed by 16 random hex characters. This is not a password; it identifies one intended delivery result.

## Receiver terminal (PowerShell)

With separate TDLib account state and local database passphrase:

    python scripts/tdlib_e2e.py --mode receive --library "C:\TDLib\tdjson.dll" --data-dir "C:\TelegramTests\receiver" --api-id YOUR_API_ID --marker "DGTEST-0123456789abcdef" --evidence "C:\TelegramTests\receiver-result.json"

It prompts locally for API hash and Telegram codes. Do not put passwords or hashes on the command line. Once authorized, it prints the controlled recipient's **numeric user ID**. The receiver waits for an incoming message containing the chosen marker. It does not print received message text.

## Sender terminal (PowerShell)

Use a second, different account and a different local state directory:

    python scripts/tdlib_e2e.py --mode send --library "C:\TDLib\tdjson.dll" --data-dir "C:\TelegramTests\sender" --api-id YOUR_API_ID --peer-user-id RECEIVER_USER_ID --marker "DGTEST-0123456789abcdef" --evidence "C:\TelegramTests\sender-result.json"

The sender calls the official createPrivateChat and sendMessage methods and waits for updateMessageSendSucceeded. If test data centers do not permit the destination chat, the script reports a failure rather than simulating delivery.

## Acceptance evidence

Both processes must exit with code 0 and leave independent evidence files:

- Sender: auth_ready: true and message_send_succeeded: true.
- Receiver: auth_ready: true and message_received: true.
- Both: test_dc: true, matching official TDLib SHA256, same test marker, separate database directories, UTC completion times.

No evidence file contains a phone number, Telegram API ID/hash, login code, account password, chat ID, or raw message content. Evidence filenames must be new and absolute; the runner refuses to overwrite existing files.

For a **dyrakDGram GUI E2E acceptance**, repeat the exchange through two running application instances using two controlled profiles. Verify authorization state transitions, session restart, incoming messages, updates, attachments, and no cross-account UI leaks. The headless probe by itself is insufficient to mark GUI E2E green.

## Blocks and limitations

- Do not claim production readiness from the native probe alone.
- Existing Telegram profile switching is restart-based. Simultaneous background sessions/notifications are not implemented.
- The test does not certify Secret Chats cryptographic E2E, voice/video media negotiation, code signing, or a third-party security audit.
- The --production switch disables test-DC isolation only with an explicit operator flag. Avoid unless specifically testing production connectivity with controlled accounts.
- Test accounts and real TDLib libraries are not available to CI, so GitHub Actions runs only deterministic protocol/unit checks.
