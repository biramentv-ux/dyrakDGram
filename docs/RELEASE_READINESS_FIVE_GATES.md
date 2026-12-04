# Five release gates: exact-SHA engineering checklist

Baseline main at triage: `415dd00b3ba3df34931e1ff141c55bb0811c300d`.
**This document is NOT proof of a release, physical-device QA, or a ruleset.**

## P0: Mobile + Flutter

- CI recorded three 10-minute unauthenticated-widget timeouts:
  `mobile/test/builtin_plugins_test.dart`,
  `mobile/test/ten_pack_test.dart`,
  `mobile/test/stage4_tools_test.dart`.
- The three unauthenticated widget denial cases now construct the controller
  without starting a fake TDLib stream. They assert disabled switches and no
  send operations synchronously, then unmount and dispose the controller.
  Separate transport-enabled unit tests still cover real authorization-state
  transitions and revocation. No Flutter test timeout is raised to mask hangs.
- Acceptance requires BOTH `Flutter source + android` and
  `Flutter source + ios` to complete successfully on the same final **main**
  SHA, plus real TDLib authorization-state smoke on Android emulator and
  iOS Simulator. Flutter mock transports alone do not satisfy this gate.
- Simulator/device QA must report whether actual pinned `td_json_client_*`
  was called, rather than only Flutter's UI reaching a placeholder.

## P0: Browser

- On baseline main, Chromium reached TDWeb authorization setup, but later
  failed at `tests/browser_chromium.test.mjs:155`: it tried to exercise a
  signed WASM plugin while no Telegram chat was authorized.
- Signed WebView transforms now require the same authenticated,
  non-secret/non-protected chat guard as built-in plugins.
- Browser smoke must start real TDWeb/WASM, show the login setup without a
  phone number, OTP, 2FA, or real Telegram test account, and confirm signed
  WASM cannot transform a draft without an authorized chat.
- The existing browser job uploads `dyrakdgram-github-pages-ready-${SHA}`
  and `dyrakdgram-tdweb-alpha-${SHA}` after passing Chromium/CSP checks.
  Fetch the artifacts for the exact **main** SHA and verify file hashes.

## P0: CodeQL and repository protection (#36)

- On baseline main, all four relevant CodeQL analyses (Actions,
  JavaScript/TypeScript, Python, Rust) passed. `c-cpp` failed with
  `No source files found`; the repository Git tree had **zero** tracked
  first-party `.c/.cpp/.h/.hpp` etc. files.
- Native TDLib is an external pinned native dependency. It still requires
  dependency/provenance/security review. CodeQL scanning of this repository
  cannot claim to cover its downloaded source or prebuilt native libraries.
- This change replaces the inapplicable `c-cpp` job with
  **Check C/C++ tracked-source scope**. That check fails if any tracked
  first-party C/C++ source/header appears, forcing maintainers to add a
  real configured `c-cpp` extractor/build job. Do not waive on failure.

**Owner/admin action required, cannot be executed through this GitHub App:**
1. In Repository Settings → Rules → Rulesets, create an active branch
   ruleset for `main` (or equivalent branch protection).
2. Require pull requests, at least one reviewer, up-to-date branches, and
   successful checks:
   - `Flutter source + android`
   - `Flutter source + ios`
   - `Static TDWeb WASM bundle + browser security tests`
   - `Analyze (actions)`
   - `Analyze (javascript-typescript)`
   - `Analyze (python)`
   - `Analyze (rust)`
   - `Check C/C++ tracked-source scope`
   - `Rust and frontend (ubuntu-22.04)`
   - `Rust and frontend (windows-latest)`
   - `Rust and frontend (macos-latest)`
   Include required exact-SHA native TDLib build/Simulator/emulator checks
   once their check names are stable. Do not make a check required if path
   filters can skip it; ensure all required workflows run for every PR.
3. The `mobile.yml` and `apple-preview.yml` checks now run on every PR and
   `main` commit without `paths` filters; their regression test executes
   in CodeQL's `cpp-scope` job. Require the exact check names shown in the
   GitHub Actions UI, including both Flutter platform jobs. Simulator-only
   builds are not proof of native TDLib login.
4. Restrict bypass permissions and test a deliberately failing PR.
5. Save screenshots/API proof of enforced rules and the failed merge attempt.
6. After merging, collect `push` workflow runs on the resulting 40-character
   `main` SHA; PR-head green does not equal merge-SHA green.
7. Confirm the gated six-client archive has that same SHA, manifests and
   hashes; unsigned review bundles are NOT signable releases.

## P1: Physical iPhone and Android (#4, #30)

The following require real, authorized devices and two consenting
controlled accounts (not a simulator or synthetic transport):

| Test | Required evidence |
| --- | --- |
| Real login | Device model, OS, TDLib ABI + hash, one-time redacted authentication flow |
| Two-way delivery | Unique non-sensitive message IDs, send and receive timestamps on BOTH devices |
| Network loss | Offline/airplane transition, reconnection, recovery and replay-duplication check |
| Logout and clean state | Local data clearing and session revocation observations |
| Feature parity | Per-capability 64-item matrix, actual behavior, no mock-only pass |

Attach redacted logs, device IDs hashed or masked, test version, commit SHA,
and signed tester receipts. Never upload OTPs, auth keys, passwords,
unredacted chat data or phone numbers. No QA evidence means NO device approval.

## P1: Independent audit and publisher signatures (#42, #5)

- Independent reviewer must sign a **separately verified** report covering
  TDLib/native dependency SBOM, SHA-256/provenance, vulnerability and license
  assessment, plugin sandbox escape/DoS/fuzz/grant revocation, and update chain.
- Produce signed Windows installer, notarized macOS DMG, signed Android
  APK/AAB, signed iOS IPA and verified Linux package. Attach checksums,
  chain verification, Apple notary results and clean install/upgrade/rollback
  transcripts tied to exact source SHA and binary hashes.
- Signatures must be made by actual publisher-controlled keys and independently
  checked. Never invent keys, audits, notarization or device telemetry.
- Unmet checks remain release blockers. See #36, #42, #5, #4, #30.
