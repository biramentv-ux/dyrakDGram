# dyrakDGram: Safe Telegram Recovery and Export Dashboard

**Status:** source-level, browser and desktop UI increment. The tool is an offline
evidence viewer, **not** an unblocker for Telegram groups restricted for Terms
of Service violations. No claim is made that deleted messages or server-blocked
groups can be recovered, and no success percentages are asserted.

## Four implemented surfaces

### 1. Read-only file scanner
Click **🗃 Recovery → Scan local copy** to choose a folder using the browser's
directory chooser. This lists only file names and byte sizes, classifying
user-selected `.json`, `.html`, `.htm` and common media extensions. No
file contents are read during scanning. Hidden OS/session and tdata-like
paths, key files, database files, `.session` and `.dat` files are skipped.
Maximum 3,000 entries per scan.

This is NOT a global filesystem scanner and cannot discover arbitrary paths,
including protected Telegram Desktop databases. It respects browser/webview
file picker sandboxing and does not modify originals. Other apps may have
exported data to a custom folder; select that user-owned export folder, not
a live Telegram account database.

### 2. Telegram Desktop JSON/HTML import
Use the official Telegram Desktop *Export chat history* option, selecting
JSON or HTML. Then select one or more files using **Import JSON/HTML**.
The importer handles:
- Per-chat `result.json` with `messages` and `name`.
- Account-level `result.json` with `chats.list[].messages`.
- Telegram Desktop `messages.html`/paginated HTML with
  `class="message"`, `id="messageN"` and text/sender information.

Text, sender name, date and relative media filename references are converted
to an independent, bounded internal view. The module never appends imported
HTML to the DOM, creates scripts, evaluates downloaded code or follows links
from an export. HTML is parsed as text only and may omit advanced formatting
or complex service messages; JSON is recommended for accuracy.

Limits: 12 imported files, max 8 MiB each, 10,000 messages in the session.
Large Telegram exports need slicing/export pagination in a later increment.
Media remains in the selected original files: this module only reports
references and does NOT copy/open external files.

### 3. TDLib permitted chat history
After logging in through the existing official TDLib/TDWeb flow and opening
a chat the signed-in account is permitted to read, click
**Read selected chat history via TDLib**. The app asks for explicit
confirmation and uses `getChatHistory` with the selected chat ID,
bounded 50-message pages and a maximum 300 messages.

The code excludes known protected-content and secret chats. It checks the
authorized state and selected-chat identity before/after each page. Replies
are matched using unique `@extra` identifiers and a 15-second timeout.
The app does not send `viewMessages` from the recovery module, mark anything
read, add a membership, access deleted Telegram history or submit a
recovery request to an external server. The main messenger may independently
mark a selected chat as read during its ordinary operation.

**Server limitation:** TDLib only returns history Telegram currently permits
for the account. A group restricted by Telegram will not be magically restored.
This path has not been validated with the owner's live account or physical
devices, and is not a production completion claim.

### 4. Search and export dashboard
The modal lists imported/TDLib messages, supports in-memory case-insensitive
search and downloads **JSON** or **CSV**. CSV escapes quotation marks,
line breaks and leading spreadsheet formula characters to avoid accidental
Excel formula execution. Preview is capped at 200 rows per visible page;
the exported file includes all recovered rows. Data is not persisted to any
cloud or browser database. Clear data manually; data is also cleared on
Telegram logout or when authorization leaves the ready state.

## Secure-by-design constraints

- **No** `tdata`, `.session`, password, OTP, API hash or Telegram encryption
  key access. No Telethon account login or recovery bots.
- **No** network requests, analytics uploads, backend or external web archive
  crawling from the recovery module.
- **No** group/ban bypass, session theft, content-protection bypass,
  deleted-message resurrection or false success guarantees.
- Local exports can contain private information about other people.
  Use only data that you have legitimate rights to retain and process.
- Downloaded JSON/CSV are unencrypted. Store them in an access-controlled
  directory or encrypt them externally if retention is required.

## Test and verification

```bash
node --check web/app/recovery_core.js
node --check web/app/recovery_ui.js
node --test tests/recovery_core.test.mjs
python3 scripts/generate_i18n.py --check
npm install --prefix web/browser --ignore-scripts --no-audit --no-fund
node scripts/build_browser.mjs
```

All core functionality is covered by deterministic unit tests. CI also
assembles the bundled TDWeb and tests Chromium. This is **not** yet a
live-account recovery acceptance test.

Real-device acceptance must cover a consenting account with an accessible,
non-protected chat, Telegram Desktop JSON/HTML export, logout while a TDLib
page is in flight, expired session, 404/inaccessible group, file-size limits,
malicious HTML input and CSV formula strings on Windows/macOS/Linux browsers
and Android/iOS webviews. Do not expose personal data in CI logs.

## Official documentation

- Telegram Desktop export: https://telegram.org/blog/export-and-more
- TDLib getChatHistory: https://core.telegram.org/tdlib/docs/classtd_1_1td__api_1_1get_chat_history.html

No DNS, domain, GitHub Pages settings, Vercel deployment, Telegram login
session or release signing are altered by this source-only increment.
