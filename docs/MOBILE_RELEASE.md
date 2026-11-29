# Mobile Release Gate: iOS and Android

**Engineering foundation added for Flutter + official TDLib; neither app is approved for public release.**
Any claim of 100% feature parity or 100% test coverage requires evidence, not a passing mock test.

## Implemented in mobile source

| Area | Status | Verification |
| --- | --- | --- |
| Shared Android/iOS UI | Implemented | Flutter source; CI build jobs pending |
| TDLib JSON transport | Implemented with FFI + isolate | Native lib/link smoke pending on real devices |
| API configuration & production/test DC separation | Implemented | Fake TDLib tests |
| Random encrypted database keys in secure OS storage | Implemented | Unit test; real device persistence and backup behavior pending |
| Phone/code/2FA/email/registration | Implemented | TDLib event-driven, mocked tests |
| Chat list and text messages | Implemented | TDLib event-driven, mocked tests |
| Native message delivery | Unverified | Requires controlled two-account test |
| Voice/video calls, full media, notifications | Not implemented | Release blocker for broad feature parity |
| Simultaneous multiple accounts | Not implemented | Release blocker for broad feature parity |
| Signed pure-WASM text plugins | Source implemented | WASD isolate, Ed25519, consent/revocation tests in CI; physical Android/iPhone sandbox verification missing |
| Android signed AAB/APK | Not built | Native TDLib + signing + on-device tests required |
| iOS signed IPA/TestFlight | Not built | Native TDLib + signing + on-device tests required |
| 100% tests/feature coverage | Not achieved/verified | Measured LCOV and all gates required |

## Apple Simulator startup and separate macOS package previews

The optional [Apple developer previews](APPLE_SIMULATOR_PREVIEW.md) workflow creates a fresh Xcode iPhone Simulator, installs and launches an actual Flutter simulator `.app` (with TDLib unavailable), packages an unsigned iPhone device `.app` separately, and bundles a real Tauri macOS `.app`. They are **review artifacts only**, with SHA256 checksums; no signed IPA, native TDLib, TestFlight submission, notarization, or physical phone/account QA is inferred.

## CI stages

`mobile.yml` regenerates standard Flutter Android/iOS project scaffolds, resolves packages, analyzes Dart, runs unit tests, writes LCOV, and attempts native debug compilations on Linux and macOS runners. These builds intentionally **do not** include unverified native TDLib and **must not** be distributed as working Telegram clients.

Run local coverage:
```sh
cd mobile
flutter create --platforms=android,ios --project-name dyrakdgram_mobile --org eu.dyrakarmy .
flutter pub get
flutter test --coverage
cd ..
python3 scripts/mobile_coverage.py mobile/coverage/lcov.info --min 100
```
The final command intentionally fails if measured production line coverage is less than 100%. Line coverage alone does not prove correctness, security or behavioral feature parity.

## Hard release gates (all required)

1. Pin official TDLib source revision, build Android ARM64/ARMv7/x86_64 and iOS device/simulator variants; record SBOM, licenses, reproducibility and SHA256 checksums.
2. Bundle native TDLib and all needed C++/crypto dependencies; verify symbol exports. Launch on **physical Android and iPhone devices** with successful initial TDLib authorization state.
3. Use dedicated Telegram test DC accounts and perform *two-device/two-account* real text delivery: sender success AND independently observed receiver update, no private data in CI logs.
4. Validate photo/document transfer, pagination, reconnect, switching apps, force-close, power loss, sleep, offline queue, logout and data recovery.
5. Audit iOS Keychain and Android Keystore use, backups and uninstall behavior, crash logs, secrets exposure, file handling, and transport security. No in-app fake Premium/Stars features.
6. Implement production requirements: background notifications, media experience, secret-chat UI, accessibility, privacy controls, account switching, localization and relevant Telegram features defined in a signed-off parity matrix.
7. Measure 100% automated line coverage **if that remains the chosen gate**, plus independent E2E and negative-path tests; security review and QA signoff must both pass.
8. Sign and install release APK/AAB and IPA; obtain Play Console and Apple developer distribution credentials; finish App Store privacy/compliance review. No store listing or release tag until done.

## Platform integration documentation

See [mobile/README.md](../mobile/README.md), [official TDLib](https://github.com/tdlib/td), and [Flutter native interoperability](https://docs.flutter.dev/interop/bind-native-code). Neither API keys nor app signing certificates should be checked into GitHub.

Coverage integrity: the LCOV reporter checks that all `mobile/lib/*.dart` files are included. A report which omits an untested production file is rejected rather than reporting an artificially inflated percentage.

## Machine-readable 100% feature parity gate

The current inventory is tracked in [mobile/FEATURE_MATRIX.json](../mobile/FEATURE_MATRIX.json).
Its full release gate is `python3 scripts/mobile_feature_gate.py --release`.
Every feature requires independent, platform-specific run evidence for both iOS
and Android before it is marked `device_verified`. The regular CI prints actual
verified counts but does not pretend mocked TDLib tests or source-only code
paths establish real mobile parity. This gate intentionally fails for current
engineering previews.

## Release readiness verification (strict SHA)

After the desktop and mobile workflows complete on the same `main` commit, run the `Release evidence gate` GitHub Actions workflow. It checks **desktop + mobile + CodeQL** run conclusions against the *exact 40-character merge SHA*; PR checks alone are not enough. Use the `release` option to additionally enforce signed physical Android/iPhone test receipts, all 105 plugin scope records, complete feature parity and signed package hashes. Current evidence stores are intentionally empty. See [device QA contract](DEVICE_QA_RELEASE_GATE.md).
