# Physical device QA receipts and exact-commit release gate

**Status: NO PHYSICAL DEVICE RECEIPTS PRESENT. RELEASE BLOCKED.** Mock TDLib tests are not physical QA.

The verifier `scripts/release_gate.mjs` supports two different gates:
1. `--ci-snapshot /path/to/github-workflow-runs.json --commit 40hex` checks **desktop + Android/iOS mobile + CodeQL** runs that have `event=push`, `head_branch=main`, and **exactly the same merge SHA** with `completed/success`. A green earlier PR SHA does not satisfy this.
2. Add `--release` to require **105/105 verified legacy plugins** on desktop, Android and iOS, complete mobile parity, cryptographically signed independent Android+iPhone QA reports and five signed installable platform artifacts with hashes. This intentionally fails for now.

Use GitHub Actions `Release evidence gate` workflow_dispatch on `main` to run against the current head SHA; use the `release` input for full criteria. No release tag is emitted by this verification workflow.

## Independent six-platform dependency and real desktop signature evidence

The strict signed-production gate additionally requires **six** Ed25519 signed
dependency review receipts (Windows, macOS, Linux, Android, iOS, Web), each
binding the same exact commit to a reviewed dependency report hash.
The registry `qa/evidence/dependency_reviews.json` is empty until genuine
independent reviewers have approved results. The review signer must hold the
`independent_dependency_reviewer` role in the existing trusted public reviewer
keyring. Unsigned source pins, CodeQL, an SPDX inventory, and CI smoke tests
cannot satisfy this condition.

Real publisher signature verification is available for Windows (existing
Authenticode packager), Android/iOS (existing signed native mobile script),
and now macOS Developer ID + notarization and Linux detached GPG signatures.
None grants real-device Telegram login proof by itself. See
[Production release verification](PRODUCTION_RELEASE_VERIFICATION.md).

## Separate headless E2E receipt pairing does not count as physical QA

A human-controlled TDLib test-DC experiment can now emit **two redacted
schema-v2 headless receipts** (sender and receiver). Running
`scripts/tdlib_e2e_pair.py` locally verifies that both receipts have a shared
random delivery-marker hash, independently identified reciprocal accounts,
distinct TDLib state profiles, verified library hashes, and bounded UTC times.
The verifier never loads or trusts a personal chat or SMS code, and never creates
a device attestation. Its output has the literal
`classification=UNATTESTED_HEADLESS_TDLIB_RECEIPT_PAIR` and all GUI,
physical-device and production flags are **false**. The two records remain
untrusted without a real independent network/QA witness.

This evidence is useful for a controlled command-line protocol probe, **not**
for `qa/evidence/device_receipts.json` or the platform-level `telegram_login`
and `two_account_e2e` gates below. Real Android and iPhone tests still require
their **own** independently signed physical-device QA evidence. See
[Controlled two-account test DC](CONTROLLED_E2E.md).

## Real-device test IDs (each required on Android + iPhone)

| Test ID | Expected independent proof |
|---|---|
| `import` | OS file picker, valid JSON schema import, UI visibility, correct per-account directory |
| `persistence` | Restart app and confirm active/disabled plugin state survives only in the same account |
| `wrong_schema` | Unknown executable fields, wrong manifest schema, oversize and path traversal are refused |
| `symlink_storage` | Symlink/non-regular storage and backup/restore mutation cannot access private data |
| `profile_switch` | Different Telegram accounts must not see each other's installed templates |
| `no_auto_send` | After choosing a template, verify **no TDLib sendMessage** until user presses Send |
| `telegram_login` | Real native TDLib starts, authenticates with a dedicated Telegram test DC account |
| `two_account_e2e` | Sender send succeeded AND independent recipient update on a second controlled account |

The repository's `qa/evidence/device_receipts.json` and `qa/evidence/trusted_reviewers.json` are intentionally **empty**. An authorized QA lead creates an **Ed25519** keypair outside GitHub and submits a reviewed public SPKI DER (base64) trust key, not a private key. Each reviewer signs the canonical sorted-key JSON receipt without `signature_ed25519`. The receipt binds the full 40-byte Git SHA, physical device model/OS, SHA-256 pseudonymous device identifier, pinned native TDLib SHA256, built app SHA256, test DC flag, timestamp and eight passed tests with hashed evidence artifacts under `qa/evidence/`. CI verifies all file hashes, signature, and signer revocations.

Do not include phone numbers, 2FA secrets, recovery codes, API hashes, Telegram private messages, device serial numbers or Apple/Google signing keys in these files. Recording evidence must redact or use dedicated disposable test DC accounts only.

**Security limitations:** a reviewer-signed receipt proves who attested to a test and that its evidence files are unchanged; it does NOT independently verify that a device is physical, that a tester did not fabricate evidence, or that Apple/Google code signatures are valid. CI's release-archive `signature_verified` flag is an audited input, not a replacement for `apksigner verify`, `codesign --verify`, notarization, or independent device-lab review.

Plugin package signature preflight lives at `scripts/plugin_security.mjs`. It checks Ed25519, exact package hash, revocation, minimum compatible version, version downgrade prevention and **explicit per-version/per-platform user opt-in**. `execution_permitted: false` is hard-coded. It does not sandbox or load executable plugins. Unreviewed historical Python/Spotify/Premium payment scripts remain untrusted and disabled.

## Gating the same exact merge commit in CI

The desktop and mobile workflows run on pushes to `main`. When both have completed, trigger **Actions → Release evidence gate → Run workflow** using `main`. The script resolves HEAD and requests GitHub Actions for that same full commit SHA. It rejects PR-only success, stale commits, missing CI workflows, cancelled runs and any non-green CodeQL run. The `release=false` input checks CI identity only, not physical proof. The `release=true` input is expected to reject this repository until device receipts, 105/105 acceptance and signed distributables are independently recorded. No build is automatically declared installable by this gate.

## Mandatory source-level mobile policy check

After generation, before compilation: `python3 scripts/mobile_platform_audit.py --platform android` or `--platform ios`. It validates Android backup/data-transfer exclusions, dangerous permission denylist, cleartext traffic controls, iOS ATS/file sharing, restrictive entitlements and the installed native backup-exclusion channel. Security audit notes and limitations are in [PLUGIN_PLATFORM_SECURITY_AUDIT.md](PLUGIN_PLATFORM_SECURITY_AUDIT.md). Only final merged manifests, signed artifacts and device behavior can validate the actual release.

## Shared deliveries are counted once

The verified release gate loads `shared/plugins/release_scope.json` before evaluating device receipts. Its canonical delivery IDs show **105 historical labels but 102 distinct implementation units** (auto-reply, scheduling and terminal aliases are counted once). Every label still requires a documented scope decision; every distinct unit requires approval, source tests and real-device evidence. Entries are currently pending/blocked, not approved. See [PLUGIN_SCOPE_105.md](PLUGIN_SCOPE_105.md).
