# Roadmap to a complete and verifiable dyrakDGram

**Do not claim 100% functionality without passing each release gate.** Use the official Telegram API and local security practices rather than simulating server-side entitlements.

## Gate 0: Build and code integrity
- [x] Rust/Tauri desktop boot path exists.
- [x] TDLib JSON worker and event IPC implemented.
- [x] Initial cross-platform CI compilation and UI mocks added.
- [ ] All checks pass on the current commit.
- [ ] Native TDLib library loaded and initial authorization update observed on real Windows 11.
- [ ] Security/audit review of native imports, cryptography, data directories and binary provenance.
- [ ] Dependencies locked, releases signed and verified.

## Gate 1: Real Telegram messaging
- [ ] Confirm API ID/hash and authenticated session in controlled Telegram test environment.
- [ ] Send text between two test accounts, verify receipt, order, retries and error reporting.
- [ ] Validate local TDLib profile encryption on restart and wrong-passphrase handling.
- [ ] Catch up chat updates after loss of network, sleep and process restart.
- [ ] Complete session shutdown and clean database close.
- [ ] Ensure chat pagination and read receipts against current TDLib stable.

## Gate 2: Modern messenger features
- [ ] Reliable chat lists, folders, pinned chats, channels and topic navigation. **Source increment:** main and archive lists, official `getChatFolders` tabs, pin/unpin, mark-unread, move between main and archive, `searchPublicChat` by username, and a first page of `getForumTopics` on desktop web and mobile. This is not a full channel/topic client. Live TDLib confirmation is still required.
- [ ] User and chat search, messages search, pagination, drafts and typing state. Known-chat server search uses official `searchChatsOnServer`. Text drafts sync with `setChatDraftMessage` to the same account only. Typing uses `sendChatAction` and is suppressed by Ghost Mode. It does not hide online presence. Global public discovery and native E2E are still missing.
- [ ] Sending/receiving attachments and media, photo and video previews, voice notes, stickers. Native OS file picker supports sending documents/photos/video/audio/GIF, but without live delivery verification. Photo/video/animation messages can show the official TDLib minithumbnail. Voice recording and sticker panels are not complete.
- [ ] Message edit, delete, forward, reply, react, schedule and saved messages. Edit/delete/reply and code-path forwarding/emoji reactions are integrated into the UI but **not** confirmed by a live native TDLib E2E test. One-time scheduling and Saved Messages (`createPrivateChat` with your own user id, `force: false`) are wired on web and mobile. Outgoing read ticks use `last_read_outbox_message_id` only. Not a live E2E proof.
- [ ] Notifications, background runtime, reconnect and connection UX. **Source increment:** optional browser notification while the tab is hidden. The body is only "New message" — never the text, and never for secret, protected, outgoing or streamer-masked chats. This is not an OS background push.
- [ ] Language packs (BG/EN/RU), accessibility, keyboard navigation and screen reader testing.

## Gate 3: Security and multi-account
- [ ] Separate encrypted TDLib profiles, secure credentials and profile switcher. **Implemented in code:** 16-entry local profile index with separately salted TDLib roots, safe restart-based switching, and stale session guard. **Still required:** actual multi-account smoke tests, simultaneous workers/notifications, OS keyring integration and independent security audit.
- [ ] OS keychain integration and zeroization review.
- [ ] Secret Chats only through officially supported Telegram encryption, with independent verification.
- [ ] Signed, reproducible installers, native binary SBOM and update verification.
- [ ] Privacy audit, crash reports with privacy controls, automated E2E and soak tests.

## Gate 4: Verified extension platform
- [ ] Signed and sandboxed plugin API, permission prompts, plugin lifecycle, compatibility checks and developer documentation. **Partly built:** strict data-only local message-template JSON importer with no third-party code execution and manual-only message send; not equivalent to a general extension SDK.
- [ ] Working utility, automation, media and integration plugins implemented and tested one by one.
- [ ] Spotify access only via permitted official interfaces and legal media downloads. Do not claim direct MP3 server downloads where not supported.
- [ ] Any Premium / Stars feature reflects the actual Telegram account and official entitlement checks; never fake purchase success.

## Definition of done
A function is only considered DONE when: (1) integrated into running product, (2) reproducible tests pass, (3) errors and offline behavior are covered, (4) security implications are reviewed, (5) documentation shows known limitations, and (6) a packaged build works for the claimed platform.

## Mobile platform expansion (Android and iOS)
- [x] Flutter cross-platform source, event-driven login/chats/messages and a TDLib worker isolate added to `mobile/`.
- [x] Automated mocked mobile controller tests and Android/iOS scaffold compilation workflow defined.
- [ ] CI checks pass on the exact proposed mobile commit (including both platform compiles).
- [ ] Official TDLib binaries independently built and linked into each architecture.
- [ ] Real-device login, two-account end-to-end messaging and database-key persistence tested.
- [ ] Background notifications, media playback/upload, calls, accessibility, multi-account, security audit and signed builds.
- [ ] 100% feature checklist and 100% measured production-line coverage, without relying on mocks as network proof.

The full release checklist and coverage command are in [MOBILE_RELEASE.md](MOBILE_RELEASE.md).
