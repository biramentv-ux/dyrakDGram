# Legacy plugins: Stage 5A local files and multimedia

**Status: source increment in a feature branch, not a released cross-platform capability.**

The historical 105-item catalogue is a registry of requests, not a set of installed
plugins. This increment implements a limited **first-party Web/Desktop WebView**
slice for these five stable IDs:

| ID | Scoped source implementation | Not implemented |
| --- | --- | --- |
| legacy-028 | User-selected local file metadata manager | Device-wide filesystem manager, Telegram uploads |
| legacy-051 | Browser audio element with explicit playback | Professional DSP, background audio |
| legacy-052 | Browser video element with explicit playback | Transcoding, DRM playback |
| legacy-059 | Local PNG/JPEG/WebP canvas conversion and explicit download | Bulk transcode, animated files, metadata preservation |
| legacy-060 | Session-only media categorization and filtering | Persistent organization or cloud indexing |

## Security and consent

- Every function starts **disabled**. The user must select an allowed normal chat
  and explicitly enable the feature. Selected files are never read from Telegram,
  discovered from directories, or sent to external endpoints.
- Only native browser file-selection provides File objects. A maximum of 12 files,
  24 MiB each, 96 MiB aggregate, may be held in this temporary session.
- File metadata remains in memory. Audio/video preview uses local Blob URLs,
  revoked on repaint, chat/account change, logout, consent revocation or panel close.
- Image conversion is subject to a browser codec check, a 4096 × 4096 maximum and
  an area cap of 16 million pixels. Image output is downloaded only by user click.
- The UI uses DOM text nodes, not HTML injection. It has no TDLib commands,
  automatic send, arbitrary URL fetching, OS file browsing, or persistent storage.
- Android/iOS Flutter clients **do not yet have these new widgets**. Mainline
  catalog and cross-platform release gates must not mark them as fully integrated.

## Next stages (not shipped in 5A)

1. Complete local file tools, media editing, and preview of additional formats with
   cross-platform Flutter implementation and real-device QA.
2. Advanced developer/productivity tools: scoped JSON, text and code tooling,
   without an arbitrary terminal shell or unrestricted network.
3. Security: auditable encrypted local-file export, permission overview, revocation
   and safe recovery. Do not claim all Telegram chats have E2E encryption.
4. Automation: opt-in, rate-limited workflows with per-chat scope, logs and manual
   review. No unsolicited messages or unattended remote execution.
5. External platforms: individual official OAuth/API integrations, token isolation
   and terms/license review, never scraping private content or bypassing entitlements.

## Validation

Run:

  node --test tests/stage5_files_media.test.mjs tests/stage4_legacy_catalog.test.mjs
  python -m unittest tests.test_plugin_catalog tests.test_plugin_scope

These are source and mock checks. Passing them does **not** substitute for
desktop package QA, Android/iPhone tests, security review, signatures or a release.
