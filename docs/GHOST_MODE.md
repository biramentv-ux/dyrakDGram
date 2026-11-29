# Ghost Mode and session-only deleted-message journal

**Implemented source:** Windows, macOS, Linux (Tauri renderer), Chromium-style browsers
(TDWeb), Android and iOS (Flutter). **Device verification: pending.**
Neither Ghost Mode nor deleted-message retention bypasses Telegram server rules.
Original MIT code only. No GPL source or private Telegram data copied into this repository.

## Ghost Mode: realistic scope

The single **👻 Ghost Mode** switch combines two local behaviors:

- Do not send **this client's explicit** `viewMessages` requests
  (the "read" markers ordinarily sent when opening a chat).
- Do not send **this client's** `sendChatAction` typing requests.
  Flutter emits these actions only while typing when suppression is off.
  The current browser/desktop renderer never sends typing actions anyway.

Both controls can also be set individually. On mobile the combined switch
is on when both suppression options are active. Disabling it returns both
options to normal client behavior. In the browser/desktop renderer the switch
controls the existing read toggle; outgoing typing actions were already absent.

**Not guaranteed:** server-side last-seen / online status, story view
suppression, invisible reactions, other devices' read behavior, the server's
own receipts, scheduled-send anonymity, true offline networking or secret-chat
bypass. No TDLib guarantees of these behaviors were established. Claims of
universal invisibility are specifically out of scope.

## Deleted and edited text: in-session opt-in

- **Off by default.** Activate "Запазвай изтритите текстови съобщения" before
  the event occurs. On event `updateDeleteMessages`, the client retains only
  a text message already present in its own TDLib message map. On
  `updateMessageContent`, the client retains the *previous* text before
  updating the displayed message, but only when the revision really differs.
- **RAM only, never plaintext persisted.** Text is kept in process memory.
  No localStorage, IndexedDB, disk file, external service, diagnostics,
  exported archive or backup. Closing or restarting the client loses copies.
- **Bounded:** at most 200 records globally and 24 hours since capture.
  Expired records are cleared when the journal is next used. No background
  timer is needed. Manual **Изчисти запазеното** purges all retained records.
  Turning opt-in off clears everything immediately. Logout/account/profile
  change clears and disables the journal.
- **TDLib deletion semantics:** only `updateDeleteMessages` events with
  `is_permanent: true` and not `from_cache: true` produce a retained
  deletion. Cache-only evictions do not mean the sender deleted a message.
  If `updateChatHasProtectedContent` enables protection, the stored copies
  for that chat are immediately purged.
- **Text only:** no downloaded images, audio, attachments or caption archiving.
  Secret chats, protected content (`has_protected_content` or
  `can_be_saved: false`), messages marked secret, TTL/self-destructing
  messages, non-text content and more than 4096 Unicode code points are
  deliberately excluded.
- **Local rendering:** entries remain in the currently selected chat's journal
  section. Streamer masking also masks archived text. Text is always displayed
  as text content; never interpolated as executable HTML, passed to a model
  or uploaded to any endpoint.

## What "save" currently does *not* mean

This is a **first, safe source implementation**, not encrypted durable
anti-recall. It only remembers text that the app had loaded *while opt-in was
active and still held in memory*. It cannot retrieve messages deleted before
receipt, erased while the client was offline, expired by Telegram, deleted
when not in the in-memory chat map, or stored as media. No server-side copies
are made. All privacy consequences of retaining someone else's messages must
be evaluated before any persistent product release.

The feature ledger keeps `anti_recall` and `edit_history` at
`partial_source`, since their **release** acceptance explicitly requires
independently reviewed, encrypted, account-scoped local persistence, bounded
user-configurable retention, backup/export controls, and real-device testing.
These requirements are **not** met by this RAM-only increment and no
encryption or persistent backups are falsely claimed. A separate opt-in,
account-keyed encryption design must be audited before persistent retention
can be enabled.

## Verification

- `node --test tests/ghost_journal.test.mjs web/app/app.test.mjs`
- `python3 scripts/generate_i18n.py --check` for full BG/EN/RU labels
- `cd mobile && flutter test --coverage` including
  `test/ghost_journal_test.dart` and TDLib fake transport integration
- Real bundled Chromium TDWeb startup in
  `.github/workflows/browser.yml`, plus desktop/mobile CI.

**Live Vercel deployment is separately versioned.** Until a newly reviewed
main commit is redeployed, the old public `*.vercel.app` build does not have
these settings even if the GitHub repository does.
