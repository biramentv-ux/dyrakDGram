# Browser File → TDWeb media upload (independent MIT increment)

## Scope and implementation

The Web client previously disabled the attachment button, while the desktop client
could use the native OS picker. This change enables a **browser-native file chooser**
and routes explicit user-selected `File` objects to the **official TDWeb worker**
using its `inputFileBlob` mechanism. It does not involve the application's
hosting backend, a third-party upload proxy or automatic file scraping.

The browser exposes five narrowly supported attachment modes:

| Chosen mode | TDLib input content | Accepted formats |
|---|---|---|
| Document | `inputMessageDocument` | Any user-selected non-empty file |
| Photo | `inputMessagePhoto` | JPEG, PNG, WebP |
| Video | `inputMessageVideo` | MP4, WebM |
| Audio | `inputMessageAudio` | MPEG/MP3, MP4/M4A, Ogg, WAV |
| GIF | `inputMessageAnimation` | GIF |

The user must first authenticate, open a chat, select an attachment category,
choose a local file and explicitly approve a confirmation dialog showing the
file's name and size. On a cancel, chat change, logout, streamer-mode guard
or invalid file, no media command is issued.

**Size:** max 20 MiB per file at the browser adapter. This is a conservative
app limit for the pinned, dated `tdweb@1.8.0` runtime, not a Telegram server limit.
Zero-byte files are denied. On accept, the original Blob/File is passed to the
TDWeb Worker for Telegram transmission; it is **not base64-encoded into page text**,
persisted by this module or uploaded to an application server.

### Security boundaries

- `validateBrowserRequest` enforces explicit, field-exact media input schemas,
  Blob/File identity, file size, filename and MIME allowances.
- Media sends require actual TDLib `authorizationStateReady`.
- Hidden payment options, proxy URLs, schedule metadata, custom reply-to
  structures and arbitrary `inputMessageContent` fields are rejected.
- No new web permissions, backend endpoints, file-system path access, request
  polling, automatic retry or chat-cache persistence are added.
- The independent MIT source includes **no GPL Telegram Web K code/assets**.
- A browser-supplied MIME type is advisory and not an antivirus check or
  cryptographic verification of file contents. A malicious file can still be
  sent as an ordinary document by a user who intentionally selects it.

**Critical:** TDLib `sendMessage` accepting a request is not proof of completed
upload or delivery. Telegram must later confirm via real `updateNewMessage`,
`updateMessageSendSucceeded` or `updateMessageSendFailed` events. The UI
deliberately reports only that a request was handed to TDWeb.

### Tests

```bash
node --check web/app/browser_media.js
node --test tests/browser_media.test.mjs tests/browser_runtime.test.mjs
node --test web/app/app.test.mjs
npm install --prefix web/browser --ignore-scripts --no-audit --no-fund
node scripts/build_browser.mjs
```

The browser workflow and Vercel builder now fail closed if the dedicated test
suite fails. There are no fake Telegram-account fixtures presented as E2E proof.

### Independent acceptance still required

1. On a temporary real or Telegram **test-DC** account in a user-authorized
   environment, send each file category to a second consenting account.
2. Confirm bytes, MIME preview, Telegram delivery state and sender/receiver
   behavior, including a failed upload.
3. Exercise airplane mode, quota exhaustion, upload interruption, session
   revocation and logout during file selection.
4. Repeat on Windows/macOS/Linux browsers, Android Chrome and physical
   iPhone Safari. Record exact client SHA, dependencies, sizes, latency
   and memory consumption.
5. Audit the aged TDWeb dependency, file transport and browser storage prior
   to any production or signing approval.

**Not included:** inbound media download/playback, upload progress bars, albums,
voice recording, video calls, full PWA offline playback, parallel multi-account
browser sessions, mobile TDLib uploads, or signed native releases. Those require
separate verified implementations.

Official compatibility references:
- https://www.npmjs.com/package/tdweb
- https://core.telegram.org/tdlib/docs/classtd_1_1td__api_1_1input_message_document.html
- https://github.com/tdlib/td/issues/3365 (browser upload persistence/quota warning)

No DNS changes, no GitHub Pages changes and no production deployment occurred
as part of this source-only increment.
