# Apple build previews: iOS Simulator, unsigned iPhone app, macOS Tauri app

## GitHub Actions

Run **Actions → Apple developer previews (iOS Simulator + macOS) → Run workflow → main**, or open a PR touching the Apple/Flutter/Tauri files. This is an independent developer-preview workflow with two macOS jobs, not a production release or a replacement for the existing four mandatory release gates.

The iOS job uses **Xcode from a hosted macOS runner** and the project's pinned Flutter 3.50.1. It regenerates the intentionally uncommitted iOS project, applies the native backup/keychain security policies, analyzes and tests the Flutter app, builds a genuine simulator `Runner.app`, then calls `xcrun simctl create` to create a **fresh iPhone Simulator** selected from the installed, available iOS runtimes. It boots the simulator, installs and launches the built app, and captures a no-account startup screenshot. The simulator is shut down and deleted after the job. The job also independently builds an **unsigned** device-targeted `Runner.app` (not an IPA).

The macOS job builds a real desktop Tauri v1 `.app` using the pinned `tauri-cli 1.6.3`, separately from the iOS Simulator. The CI does not pretend macOS runs inside the iOS Simulator.

Each job produces ZIP artifacts through Apple's `ditto`, validates their ZIP structure, writes `SHA256SUMS`, and uploads the artifacts under its exact Git commit with a seven-day retention. This preserves macOS framework symlinks and resource forks. Artifacts are review-only.

**Important**: The automatically generated Flutter `ios/` and `android/` scaffolds are deliberately excluded from source control. Keep the security hardening and audits in the workflow BEFORE any build.

## Local macOS equivalent

Requires Xcode, an installed iOS Simulator runtime, Flutter 3.50.1, Rust and the Tauri v1 CLI.

```sh
cd mobile
flutter create --platforms=ios --project-name dyrakdgram_mobile --org eu.dyrakarmy .
rm -f test/widget_test.dart
cd ..
python3 scripts/mobile_platform_config.py --platform ios
python3 scripts/mobile_platform_audit.py --platform ios
cd mobile
flutter pub get
flutter analyze
flutter test
flutter build ios --simulator --debug --no-codesign
cd ..
SIMULATOR_UDID="$(python3 scripts/apple_simulator_ci.py)"
xcrun simctl boot "$SIMULATOR_UDID"
xcrun simctl bootstatus "$SIMULATOR_UDID" -b
xcrun simctl install "$SIMULATOR_UDID" mobile/build/ios/iphonesimulator/Runner.app
BUNDLE_ID=$(/usr/libexec/PlistBuddy -c "Print CFBundleIdentifier" mobile/build/ios/iphonesimulator/Runner.app/Info.plist)
xcrun simctl launch "$SIMULATOR_UDID" "$BUNDLE_ID"
xcrun simctl shutdown "$SIMULATOR_UDID"
xcrun simctl delete "$SIMULATOR_UDID"

cargo install tauri-cli --version 1.6.3 --locked
cargo tauri build --bundles app
```

On a Mac with no installed iOS runtime, install one through Xcode Components/Platforms first. The script **fails explicitly** rather than quietly converting a failed simulator test into a green source-only build. `xcodebuild -version` and `xcrun simctl list runtimes` are included in CI logs to diagnose runner image drift.

## Optional native-TDLib-enabled Apple builds

The separate [official Apple TDLib source builds](APPLE_NATIVE_TDLIB.md) workflow uses a pinned, locally built native library rather than the source-only test apps below. It is independent of the older unsigned GUI previews and requires success in the native iOS simulator / macOS ABI smoke before producing its artifacts. Its output is **still unsigned and not production-approved**, because OpenSSL dependency security approval, physical iPhone tests and signing are separate release gates.

## What each archive really means

| Artifact | Target | What is missing |
| --- | --- | --- |
| `ios-simulator-*-NO-TDLIB-NOT-IPA.zip` | Real built `Runner.app`, installed and launched on a CI iOS Simulator | Official pinned native TDLib iOS Simulator linkage and live Telegram tests |
| `ios-device-unsigned-*-NO-TDLIB-NOT-IPA.zip` | `Runner.app` compiled for device ARM64; **not an IPA** | Linked native TDLib, Apple Developer signing/provisioning, physical iPhone QA |
| `macos-*-NO-TDLIB-NOT-NOTARIZED.zip` | Native macOS Tauri app bundle | Verified `libtdjson.dylib`, developer signature, notarization and macOS device QA |

The lack of official native TDLib is intentional and **must remain visible**: the current Flutter app can load its UI and show its native-dependency error but cannot authorize and receive Telegram messages. A successful simulator startup cannot verify phone/SMS/QR login; the TDLib FFI linker, official dependency provenance, real-account, privacy and physical-device requirements from [native integration](NATIVE_TDLIB_INTEGRATION.md) remain hard gates.

## Shipping builds later

A store-ready `IPA` needs audited official TDLib built and linked for iOS arm64, a verified Apple Developer Team, provisioning, code signing and actual device acceptance. A trusted macOS installer needs the matching verified TDLib dylib, Apple signing/notarization and end-user security QA. **Never promote these unsandboxed, unsigned developer previews as final releases**, and never put Telegram API hashes, OTPs, passwords or Apple signing keys into source or public CI artifacts.

See [mobile release gate](MOBILE_RELEASE.md) and [device QA](DEVICE_QA_RELEASE_GATE.md).