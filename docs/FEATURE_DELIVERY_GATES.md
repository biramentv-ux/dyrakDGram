# Full-feature delivery gates: TDLib, native clients and plugins

**Scope:** engineering checklist for the user-requested production target.
A status of *source increment* means code and mock tests exist. It does **not**
mean signed shipping binaries, a completed feature, verified Telegram network
behavior, or physical-device acceptance. Do not convert this checklist into
a 100% completion claim.

| Requested capability | Verified state in this increment | Non-negotiable next gate |
| --- | --- | --- |
| Controlled real-account login and message exchange | TDLib login/send source and account-scoped mock/test-DC harness exist. | Two real, consenting Telegram test accounts in an authorized environment; E2E send/receive, disconnections, code/2FA and recovery without exposing credentials. |
| Signed reproducible installers/dependencies | Native official-TDLib build and staging gates exist in source. | Pin official binary hashes, SBOM, deterministic installer artifact comparison, Windows Authenticode and Apple Developer ID/notarization using owner's keys, reproducibility report, clean OS install tests. |
| Security and session storage hardening | Desktop per-profile Argon2 key + salt; native mobile protected OS key storage; explicit plugin grants. | External FFI/TDLib/IPC/CSP/filesystem audit, malware scan, OS ACL, crash recovery, backups and account crossover tests. |
| Simultaneous multi-account connections | **Not implemented.** Profile switching restarts the one native TDLib worker. | Refactor to independent per-account workers/DBs/keys, authenticated account-tagged IPC routing, explicit unlock, process supervision and fail-closed isolation. |
| Per-account background OS notifications | **Not implemented.** | Only after simultaneous worker model: tag each update with verified account ID, opt-in OS notification grants, per-account mute and shutdown revocation; never expose secret/protected message bodies by default. |
| Telegram Secret Chats | **Source increment:** native desktop TDLib secret DB switched on; native desktop+Flutter manual create via `createNewSecretChat`; native in-chat secret search via `searchSecretMessages`. Browser TDWeb intentionally secret-disabled. | Two-device handshake, key verification and protected/TTL/deletion/restore tests; reconcile authorization and local storage. Only the official Secret Chat offers E2EE. |
| Global message search | **Source increment:** official `searchMessages` in desktop, browser and Flutter, bounded input and opaque cursor, manual click-to-open, stale-account reply denial; cloud search excludes Secret Chats. Public chats open only by an exact username via `searchPublicChat`. | Real TDLib search on large accounts, pagination boundaries, offline transition, rate/error handling and live E2E. |
| Voice/video calls | **Not implemented.** | Integrate reviewed TDLib call signaling and native VoIP/WebRTC platform engine, media key verification, permissions/foreground audio and network failure tests. |
| Media send/receive | Sending and download requests exist; no complete playback/preview suite. | Safe local-file serving/paths, progressive streaming, photo/video/audio/voice viewer, codec, accessibility, TTL and protected-content handling on each OS. |
| Notifications | **Not implemented as native push/background OS notifications.** | Distinguish foreground counters from OS notifications, app lifecycle, Android runtime permissions, iOS APNs push credentials and account-scoped cancellation. |
| Localization | BG/EN/RU source catalogue and generated Web/Flutter packs. | Native device screenshots, accessibility checks, complete fallback audit and translated error paths. |
| General sandboxed plugin SDK | Limited JSON templates, signed pure WASM text-only transforms and desktop restricted Python AST text transforms are separate capabilities. | OS-certified sandbox, signed plugin provenance and update channel, permissioned audited APIs, revocation, resource quotas and adversarial tests. No arbitrary Python/JS/Telegram privilege by default. |
| All 105 historic plugin proposals | **Not completed.** Historical registry is a claim inventory, not executable packages. | Independent per-feature legal/technical review, implementation, test+device evidence and signed release. Incompatible payment/Premium/Stars bypass claims remain blocked. |
| Automatic updates | **Not production-enabled.** | Owner-signed update manifests, pinned release feed, rollback, anti-downgrade, key rotation and cross-platform installer support. |
| Safe Spotify integration | **Source increment:** user-pasted official HTTPS content link sanitizer and draft-only share on desktop/TDWeb/Flutter; no Spotify account or API. | A licensed music/account integration would require official OAuth PKCE, least-scope tokens in secure storage and Spotify policy compliance. Never scrape, bypass DRM or download media. |

## Acceptance sequence

1. **Release baseline:** restore verified main tree, gate every PR on exact head
   SHA, CodeQL, browser, Rust Windows/macOS/Linux and Flutter Android/iOS source
   builds. Confirm HTTPS production artifact is the audited browser-only tree,
   never repository contents.
2. **Controlled messaging:** run `scripts/tdlib_e2e.py` only with explicit
   test credentials in an authorized test DC or consenting test accounts;
   retain sanitized pass/fail evidence but no codes, tokens, plaintext,
   attachments or message logs.
3. **Native security:** audit TDLib dynamic library provenance, local DB/files
   ACLs, key lifecycle and crash recovery. Dedicated device checks.
4. **Account workers/notifications:** implement independent long-lived account
   connections and authorization state machines before promising background
   messages across multiple profiles. Per-account notification preferences must
   survive restart yet never leak decrypted content without opt-in.
5. **Calls/media/Secret Chats:** device-specific functional and permission tests
   before promoting any of these to complete status.
6. **Plugin review:** do not count a historical plugin as done until code,
   permissions, signing, tests and distribution are individually proven.
7. **Release signing/deployment:** owner-provided credentials, reproducible
   artifacts and external audit gates. Never modify unrelated DNS or hosting.

## TDLib source contracts

- [Official `searchMessages`](https://core.telegram.org/tdlib/docs/classtd_1_1td__api_1_1search_messages.html)
  searches cloud chats, not Secret Chats. It returns opaque `next_offset`.
- [Official `searchSecretMessages`](https://core.telegram.org/tdlib/docs/classtd_1_1td__api_1_1search_secret_messages.html)
  is separate and requires enabled native secret-chat storage.
- [Official `searchChatMessages`](https://core.telegram.org/tdlib/docs/classtd_1_1td__api_1_1search_chat_messages.html)
  does **not** allow nonempty queries in Secret Chats.
- [Official TDLib intro](https://core.telegram.org/tdlib/getting-started)
  provides the real API/data ownership and update-model contract.

The project must never describe ordinary cloud chats as E2EE, nor pretend
that a client locally unlocks server-enforced Premium, Stars or purchases.
