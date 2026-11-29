# AyuGram + exDesktop integration inventory (verified from upstream docs)

Sources:
- [AyuGram Desktop](https://github.com/AyuGram/AyuGramDesktop/blob/dev/README.md)
- [AyuGram Ghost Mode](https://docs.ayugram.one/shared/ghost/)
- [AyuGram Desktop options](https://docs.ayugram.one/desktop/features/)
- [AyuGram saved messages](https://docs.ayugram.one/desktop/saving/)
- [exDesktop features](https://github.com/metawka/exDesktop/blob/main/README.en.md)

The machine-readable release ledger is [shared/community_feature_matrix.json](../shared/community_feature_matrix.json). It enumerates **64 distinct product capabilities**, with duplicates across source projects merged into one feature ID, never double-counted.

## Original implementation delivered in this increment

- **Streamer privacy masking (UI-only):** toggle replaces loaded chat titles and message bodies with neutral labels, masks composer input and filenames where applicable. Desktop search results are cleared. Flutter also hides message text in chat bubbles. **This is NOT the AyuGram Windows OS-level capture-blocking Streamer Mode**, and is not guaranteed to mask system notifications, previews from other apps, logs, recordings, or screenshots.
- **Only-unread chat filter:** local view over existing TDLib chat objects; does not delete, archive or mark messages read.
- **Composer character counter:** counts Unicode code points; does not permit oversized Telegram messages.
- **Suppress typing notifications:** Flutter optionally stops issuing its own `sendChatAction` requests, with no promise of hiding online presence. Desktop currently does not emit typing actions.
- **Confirm before send:** optional local confirmation before calling the normal TDLib `sendMessage`; denial results in no send attempt.
- **Existing partial features:** basic quick reactions, normal per-chat message actions, safe JSON template insertion and optional suppression of this client's explicit read requests are already present; these are not equivalent to AyuGram/exDesktop's complete behavior.

All preferences are **ephemeral session-only** in this increment. They are **off by default** and do not share any device secrets. No new native SDK privileges are requested.

## Non-negotiable source and security constraints

AyuGram Desktop and exDesktop source trees are **GPL-3.0**, whereas this repository remains **MIT**. This work uses their publicly documented feature descriptions only, not copied implementation code or artwork. Future direct source reuse requires a deliberate license-compatible migration or explicit licensing permission. No automatic import of a GPL executable plugin into the Tauri/Flutter app is implied.

No claims of fake Telegram Premium/Stars, exposing hidden members, erasing server-side limits, or guaranteed anonymous presence. Read suppression is best-effort **only for explicit calls made by this client**, not a guarantee against TDLib background behavior or other devices. An OS sandbox and signed-package admission verification are separate, unfinished tasks.

## Release acceptance

For each entry in the machine-readable ledger:
1. Independent architecture and explicit per-platform implementation criteria;
2. secure account scoping, data-retention design, permission/capability opt-in;
3. mocked regression tests, native Android/iPhone evidence, Windows/Linux/macOS builds;
4. signed distributables and independent privacy/security review.

Every platform is marked `unverified`. Do not claim complete AyuGram or exDesktop parity from source-only commits.
