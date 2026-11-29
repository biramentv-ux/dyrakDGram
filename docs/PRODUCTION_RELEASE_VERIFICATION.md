# Production release execution gates: real signatures, independent audit, device QA

**Status: BLOCKED by absent evidence, not a signed release.** This is the execution checklist for all six dyrakDGram clients. Do not treat green mock source tests or unsigned preview ZIPs as production approval.

## 1. Native clients and exact commit

All four regular CI checks, plus native Windows/Android, Linux, Apple and browser jobs, must finish `completed/success` for the **same current full main Git SHA**. Each actual binary must load official TDLib and respond to a no-account authorization-state smoke (or actual TDWeb/WASM for Web). iOS and Android must also pass their simulator/emulator FFI integration checks.

The existing `six-client-candidate.yml` refuses stale/missing native artifacts. It creates **unsigned** review output only.

## 2. Independently review the dependency chain

Run:

```sh
node scripts/native_dependency_review.mjs --commit FULL_40_HEX_SHA --output /tmp/dyrak-dependency-report.json
```

This produces a **provisional source pin inventory, not an audit or complete binary SBOM**.

Known blockers:
- `mobile/native/tdlib.lock.json` has `UNRESOLVED` versions/hashes for OpenSSL, zlib, SQLite and C++ runtime.
- The historical upstream iOS cross-build uses retired OpenSSL **3.1.5**, requiring an audited upgrade for distribution.
- Windows pinned vcpkg and Android OpenSSL **3.5.5** verify identity of sources after checkout, but pinning does **not** replace vulnerability/licensing review.
- Linux system libraries and Web npm/transitive dependencies also need installed-binary inventory, verified SBOM, third-party license/reproducibility and security review.

`qa/evidence/dependency_reviews.json` intentionally contains **zero real approvals**. An authorized independent reviewer must inspect each of the **six** binary clients, attach a redacted report under `qa/evidence/`, and sign a canonical JSON receipt with their own offline Ed25519 private key. The review's public SPKI DER key, with `role: "independent_dependency_reviewer"`, must be explicitly trusted in `qa/evidence/trusted_reviewers.json`. The receipt fields are: `schema_version`, `commit_sha`, `platform`, `report_path`, `report_sha256`, `reviewer_key_id`, `reviewed_at`, `decision: "approved"`, `signature_ed25519`.

The strict `scripts/release_gate.mjs --release` rejects absent, stale, tampered or revoked signed dependency reports on all six clients, independently of ordinary CI and publisher code signing.

A reviewer signature proves authorship and integrity of their report, **not** independent technical accuracy. The reviewer must be verified organizationally before trusting their public key.

### Automated vulnerability checks are complementary, not an independent audit

The new `.github/workflows/dependency-security.yml` invokes the official
GitHub dependency-review action on PRs, RustSec `cargo audit` for the real
`Cargo.lock` and `npm audit` on the browser package lock. Known high/critical
advisories fail those CI checks and the JSON reports are uploaded for review.
Network/service outages and unsupported package ecosystems must be investigated;
a clean result cannot prove that binary C++/OpenSSL/NDK/CocoaPods dependencies
or deployed artifacts are free of vulnerabilities. An independent reviewer still
has to review real binary dependency inventories and sign all six reports.

## 3. Real publisher signing and verification

Never paste private signing keys, Apple/Google developer secrets, Telegram API hashes or SMS/2FA codes into GitHub or ChatGPT.

| Platform | Independent publisher signing | Native verification |
| --- | --- | --- |
| Windows | Owner-controlled Authenticode/HSM key signs NSIS installer | `scripts/Package-Windows.ps1 -SigningCertificateThumbprint ... -RequireSigned` uses real `signtool` and validates the fingerprint |
| macOS | Owner-controlled Apple Developer ID signs/notarizes the Tauri `.app`; ticket stapled | `python3 scripts/check_signed_native_desktop.py --platform macos --app /abs/path/dyrakDGram.app --team-id YOUR_TEAM_ID --commit FULL_SHA --output /abs/path/verified-mac.json` |
| Linux | Owner-controlled GPG key creates a detached signature for final package | `python3 scripts/check_signed_native_desktop.py --platform linux --archive /abs/path/app.tar.gz --signature /abs/path/app.tar.gz.sig --keyring /abs/path/trusted-public.gpg --keyring-sha256 TRUSTED_SHA256 --signer-fingerprint FULL_40_HEX_FINGERPRINT --commit FULL_SHA --output /abs/path/verified-linux.json` |
| Android | Owner signs genuine APK or AAB using trusted Android publisher key | `python3 scripts/check_signed_native_mobile.py --platform android --artifact /abs/path/signed.apk --expected-android-cert-sha256 TRUSTED_CERT_SHA256 --commit FULL_SHA --output /abs/path/verified-android.json` |
| iOS | Owner configures real Apple Developer Team + provisioning and produces signed IPA | `python3 scripts/check_signed_native_mobile.py --platform ios --artifact /abs/path/signed.ipa --expected-apple-team-id YOUR_TEAM_ID --commit FULL_SHA --output /abs/path/verified-ios.json` |
| Web | Deploy exact-SHA reviewed TDWeb/Worker/WASM assets to the authorized HTTPS origin | Verify Chrome/Firefox/mobile Safari, CSP, origin, privacy and live login; a native DLL signature does not apply |

The scripts **verify actual external signatures**; they do not create publisher accounts, identity certificates or signing keys. Signing alone does not prove security or functional correctness.

## 4. Physical-device Telegram acceptance

Perform the existing [controlled two-account test procedure](CONTROLLED_E2E.md) locally, with two consenting Telegram test-DC accounts and independently checked TDLib SHA256. It prompts for sensitive credentials locally and requires independent sender success plus the second account receiving the message.

Then test **the actual applications** on physical Windows/macOS/Linux, Android phone and iPhone: QR/phone code/2FA, session restart, reconnect, account isolation, messaging, attachments and logout. For web test actual Chrome, Firefox and Safari on a physical iPhone. Keep phone numbers, codes, private messages and secrets out of public logs.

The existing [physical mobile QA evidence gate](DEVICE_QA_RELEASE_GATE.md) requires eight specific tests and Ed25519 signed reports from authorized reviewers for a real Android device and real iPhone. These ledgers are currently empty. Real desktop and web acceptance is also necessary before calling the whole product ready.

## 5. Evaluate, never fake, the production release

GitHub **Actions → Release evidence gate → Run workflow**, set `release=true` on `main`. It checks the exact source commit, independently signed dependencies, both physical mobile device receipts, signing evidence, community/legacy feature coverage, and all code-quality workflows. It **must fail** while any proof is missing. No tag or public production installer is published by that check.

The release-evidence workflow also uploads the honest provisional dependency blockers JSON; producing the report does not approve any dependency.

Do not replace the immutable `v0.5.0-alpha.1` with a new source SHA. Promote only a separately versioned release after real independent review, validated publisher signing, and physical-device/account acceptance.
