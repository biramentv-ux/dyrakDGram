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

AyuGram Desktop and exDesktop source trees are **GPL-3.0**. This repository does not currently declare a repository-wide public license. This work uses their publicly documented feature descriptions only, not copied implementation code or artwork. Future direct source reuse requires a separate legal and compatibility review or explicit permission; deleting this repository's license file does not remove third-party GPL obligations. No automatic import of GPL executable plugins into the Tauri/Flutter app is implied.

No claims of fake Telegram Premium/Stars, exposing hidden members, erasing server-side limits, or guaranteed anonymous presence. Read suppression is best-effort **only for explicit calls made by this client**, not a guarantee against TDLib background behavior or other devices. An OS sandbox and signed-package admission verification are separate, unfinished tasks.

## Release acceptance

For each entry in the machine-readable ledger:
1. Independent architecture and explicit per-platform implementation criteria;
2. secure account scoping, data-retention design, permission/capability opt-in;
3. mocked regression tests, native Android/iPhone evidence, Windows/Linux/macOS builds;
4. signed distributables and independent privacy/security review.

Every platform is marked `unverified`. Do not claim complete AyuGram or exDesktop parity from source-only commits.

## Per-feature acceptance and permission specification (schema v2)

Each of the 64 canonical features now includes a distinct functional acceptance test and explicit fail-closed negative test, expected evidence types, per-platform target status, privacy/retention/backup policy, opt-in or direct-action requirement, and separate security/privacy/legal approval flags. **These are implementation requirements, not completed reviews or signed evidence.** No owner approvals or physical-device passes are recorded.

### One-shot scheduling increment

The supported subset of upstream message scheduling uses official TDLib `messageSendOptions.scheduling_state=messageSchedulingStateSendAtDate`. It supports explicit, user-confirmed, non-recurring text messages, scheduled between 60 seconds and 367 days ahead, on desktop and Flutter. The native Tauri send boundary rejects unknown options, repeat-period settings, paid broadcasts, payment-Star flags, and invalid timestamps. This feature cannot schedule secret-chat, paid-chat, direct-channel or self-destructing message types where Telegram disallows scheduling, and it **does not** guarantee offline or invisible status. Details: [TDLib messageSendOptions](https://core.telegram.org/tdlib/docs/classtd_1_1td__api_1_1message_send_options.html), [send-at-date](https://core.telegram.org/tdlib/docs/classtd_1_1td__api_1_1message_scheduling_state_send_at_date.html).

### Evidence gate

A feature is not production-ready until its native platform behavior is reviewed, explicit privacy/storage policies are approved, signed distributables exist and physical-device tests on Android and iOS are recorded with the exact release commit. The separate historical release evidence gate remains strict. No executable .plugin/.elyx/.eaf packages are loaded as part of this work.

### Opt-in local credential warning

Desktop and mobile now include user-opted-in warnings for common secret patterns in outgoing drafts, with an additional confirmation before send. Desktop also warns before pasting flagged clipboard text. No secret values are logged, stored, or transmitted to a detection service. Unknown secret formats may be missed, and ordinary text may produce false positives. All device approval states remain unverified.

## exDesktop package inspection increment

The native desktop and Flutter source now recognize actual exDesktop Python `.plugin` and Elyx/EAF ZIP structures, and can import them **only into disabled, account-scoped quarantine**. This accounts for `plugin_formats: partial_source`, not executable format compatibility. Refer to [quarantine security contract](EXDESKTOP_FORMAT_QUARANTINE.md). No runtime, hooks, or real-device approvals exist.

### Ghost Mode and opt-in session text journal increment

A combined Ghost Mode UI toggle now binds this client's explicit read suppression and typing-action suppression where the client emits typing actions. It **cannot** spoof Telegram online/last-seen invisibility or bypass Telegram's server rules. Optional pre-consented **24-hour, 200-record RAM-only** copies of already-loaded deleted plain-text messages and pre-edit revisions have been added to the Tauri/TDWeb renderer and Flutter event handler. Secret, protected and self-destructing content is excluded; opt-out, logout and account switching purge entries. This is `partial_source`, **not** durable encrypted archive parity. Read [exact security constraints and limitations](GHOST_MODE.md). All physical device and independent privacy approvals remain pending.
