# Controlled Telegram test-DC end-to-end delivery procedure

This is a **human-operated native TDLib network test**, not a test that has already passed and not a GUI end-to-end test. Never copy API secrets, login codes, personal messages or database passphrases into an issue or CI environment.

The two probes use official td_json_client_* functions and **two different test accounts**. No accounts or credentials are bundled in the repo. The test data centers are isolated by default through TDLib use_test_dc=true.

## Before starting

1. Build and verify the **official** TDLib shared library from https://github.com/tdlib/td; check its provenance and native dependencies. Obtain its SHA-256 from an **independently reviewed build manifest or trusted release provenance**, then confirm the local binary matches it. For example, use PowerShell `(Get-FileHash -Algorithm SHA256 "C:\\TDLib\\tdjson.dll").Hash` and compare with that trusted manifest. **Hashing an untrusted binary and blindly using its own digest is not provenance verification.** Every command below requires `--library-sha256 VERIFIED_OFFICIAL_TDLIB_SHA256` and refuses a mismatch before loading any native code or prompting for credentials.
2. Install Python 3.10+ with its standard library. Run the no-login ABI check first:
   python scripts/tdlib_native_smoke.py --library ABSOLUTE_PATH_TO_LIBTDJSON
3. Obtain your own Telegram API ID/hash from https://my.telegram.org. Use two **different controlled test accounts**. Do not use an important personal account for this test. Telegram test data can be wiped.
4. Use an independent absolute --data-dir for **each** user. The script adds test-dc/ or (only when explicitly requested) production-dc/ to the root. It never touches dyrakDGram's app-data profile directories.
5. Select a random shared marker, for example DGTEST- followed by 16 random hex characters. This is not a password; it identifies one intended delivery result.

## Obtain both account IDs before sending

Each consenting test participant must know the **other** account's numeric
Telegram user ID. Resolve both IDs in separate state directories first:

```powershell
python scripts/tdlib_e2e.py --mode identify --library "C:\TDLib\tdjson.dll" --library-sha256 VERIFIED_OFFICIAL_TDLIB_SHA256 --data-dir "C:\TelegramTests\receiver" --api-id YOUR_API_ID
python scripts/tdlib_e2e.py --mode identify --library "C:\TDLib\tdjson.dll" --library-sha256 VERIFIED_OFFICIAL_TDLIB_SHA256 --data-dir "C:\TelegramTests\sender" --api-id YOUR_API_ID
```

Identity-only mode does not send anything. Its success **must never count**
as message E2E acceptance. It prints only the authorized account's numeric ID.
Both test operators should use the same dedicated profile directories and
local database passphrases for the subsequent delivery probe.

Create a **new** shared random marker for each attempt, for example:

```powershell
"DGTEST-" + [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(16)).ToLowerInvariant()
```

The marker must be `DGTEST-` followed by 16–32 hexadecimal characters.
The two terminals must use the same freshly generated marker. Do not reuse
or share it beyond the controlled test.

## Receiver terminal (PowerShell)

With separate TDLib account state and local database passphrase:

    python scripts/tdlib_e2e.py --mode receive --library "C:\TDLib\tdjson.dll" --library-sha256 VERIFIED_OFFICIAL_TDLIB_SHA256 --data-dir "C:\TelegramTests\receiver" --api-id YOUR_API_ID --peer-user-id SENDER_USER_ID --marker "DGTEST-0123456789abcdef" --evidence "C:\TelegramTests\receiver-result.json"

It prompts locally for API hash and Telegram codes. Do not put passwords or hashes on the command line. Once authorized, it prints the controlled recipient's **numeric user ID**. The receiver accepts only a fresh incoming message with **exact** expected text and sender ID, then confirms via official TDLib that its chat is a private conversation with that peer. Forwarded copies and group chats cannot count. Received text is not printed.

## Sender terminal (PowerShell)

Use a second, different account and a different local state directory:

    python scripts/tdlib_e2e.py --mode send --library "C:\TDLib\tdjson.dll" --library-sha256 VERIFIED_OFFICIAL_TDLIB_SHA256 --data-dir "C:\TelegramTests\sender" --api-id YOUR_API_ID --peer-user-id RECEIVER_USER_ID --marker "DGTEST-0123456789abcdef" --evidence "C:\TelegramTests\sender-result.json"

The sender calls official createPrivateChat/sendMessage and requires the pending outgoing message ID to match updateMessageSendSucceeded.old_message_id, the exact destination chat ID and exact text. Out-of-order acknowledgments are supported; unrelated successful sends are not proof. If test data centers reject delivery, the probe fails rather than simulating it.

## Acceptance evidence

Both processes must exit with code 0 and leave independent evidence files:

- Sender: auth_ready: true and message_send_succeeded: true.
- Receiver: auth_ready: true and message_received: true.
- Both: test_dc: true, matching official TDLib SHA256, matching marker_sha256 (without exposing the marker), independent state directories, UTC completion times, and explicit peer-user ID inputs. Identity-only receipts cannot prove E2E.

No evidence file contains a phone number, Telegram API ID/hash, login code, account password, chat ID, or raw message content. Evidence filenames must be new and absolute; the runner refuses to overwrite existing files.

For a **dyrakDGram GUI E2E acceptance**, repeat the exchange through two running application instances using two controlled profiles. Verify authorization state transitions, session restart, incoming messages, updates, attachments, and no cross-account UI leaks. The headless probe by itself is insufficient to mark GUI E2E green.

## Automated matching of the sender and receiver's real headless receipts

**New source-level integration:** `scripts/tdlib_e2e.py` now records version 2
privacy-preserving receipts for send/receive probes. The two numeric Telegram
user IDs are NOT written into either receipt. Instead, the fresh shared random
marker acts as an HMAC-SHA256 key to produce account, peer and state-directory
fingerprints. The output also includes the marker hash, pinned TDLib SHA256,
UTC completion time and TDLib's separate send/receive success flags.

**Both independent operator terminals must successfully finish first**, writing
their respective private evidence files with `--evidence ABSOLUTE_NEW_PATH`.
Then an authorized operator can compare them locally, using a verified TDLib
binary SHA256 obtained from independently reviewed build provenance:

```powershell
python scripts/tdlib_e2e_pair.py --sender "C:\TelegramTests\sender-result.json" --receiver "C:\TelegramTests\receiver-result.json" --expected-library-sha256 VERIFIED_OFFICIAL_TDLIB_SHA256 --out "C:\TelegramTests\paired-result.json"
```

The validator requires **two different account fingerprints**, reciprocal
sender/receiver peers, distinct TDLib state directories, a common fresh marker,
exactly matched TDLib SHA256, test data center authorization, sender
`updateMessageSendSucceeded` and recipient `updateNewMessage`, sane execution
times, UTC timestamps within 15 minutes of each other and both newer than 24
hours. It rejects duplicates, symlinks, old schema, unknown data fields (including
phone numbers), plaintext credentials, insecure POSIX private evidence permissions and
overwriting an existing output file. It prints no sensitive payloads.

Successful pair validation writes `UNATTESTED_HEADLESS_TDLIB_RECEIPT_PAIR`
with `headless_receipt_pair_consistent=true`, but
`real_network_delivery_independently_attested=false`,
`physical_device_qa_verified=false`,
`gui_e2e_verified=false` and `production_release_approved=false`.
**Important:** The validator does not independently attest that the receipts
were generated by actual network requests or authorized hardware; records can
be forged. The two sender/receiver native processes and an independent QA
witness are still needed for a trustworthy real-world outcome.

No phone number, API hash, 2FA password, raw Telegram text, message IDs, device
IDs or database encryption key is used by the pairing validator. It does NOT
create or sign `qa/evidence/device_receipts.json`; actual graphical/mobile
physical QA and authorized reviewer signatures remain separate.

The receipt matcher has no persistent used-marker registry and therefore cannot
prove that a marker was not reused within the 24-hour window. On Windows,
operators must save receipts in a private user directory and verify NTFS ACLs
separately: POSIX chmod restrictions do not validate Windows permissions.

GitHub CI runs only **simulated unit tests** covering proper consistency,
wrong recipients, mismatched hashes, stale timestamps and mismatched marker hashes, same-account
profiles and fail-closed storage. CI will NOT claim that a real Telegram
account was logged in or that any physical device passed QA.

## Blocks and limitations

- Do not claim production readiness from the native probe alone.
- Existing Telegram profile switching is restart-based. Simultaneous background sessions/notifications are not implemented.
- The test does not certify Secret Chats cryptographic E2E, voice/video media negotiation, code signing, or a third-party security audit.
- The --production switch disables test-DC isolation only with an explicit operator flag. Avoid unless specifically testing production connectivity with controlled accounts.
- Test accounts and real TDLib libraries are not available to CI, so GitHub Actions runs only deterministic protocol/unit checks.
