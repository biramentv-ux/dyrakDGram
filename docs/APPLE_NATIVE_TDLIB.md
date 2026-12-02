# Official Apple TDLib: macOS + iOS device and Simulator

**Status:** source-pinned native developer builds. Not approved for a signed or public production release. Build and real-device outcomes are proven only by successful CI and independent QA.

## Build implementation

The exact upstream TDLib revision and Git tree are taken from `mobile/native/tdlib.lock.json` (TDLib 1.8.71, commit `fb93d53452290a7d3baa471e0e527e2a81e3411d`). The script `scripts/build_official_tdlib_apple.sh` checks both, builds the real `tdjson` binary, and refuses missing Mach-O symbols, unsupported libraries or unexpected dynamic Homebrew dependencies.

- macOS: build a real `libtdjson.dylib` from pinned source, run the official JSON C API's `getAuthorizationState` without a Telegram account, stage the native library in Tauri's resources, build a `.app`, and repeat the native smoke against the packaged library. Runtime loading uses the existing `src-tauri/src/tdlib.rs` resource resolver.
- iOS: generate TDLib source on the host, build OpenSSL for device and Simulator using the upstream example patched at the exact pinned TDLib commit, compile both variants into dynamic `libtdjson.framework` bundles, and combine them into `libtdjson.xcframework` using Xcode. iOS and CocoaPods do not support embedded standalone third-party dylibs. Staging verifies the SHA-256 of both actual framework slices against the source build provenance. The opt-in local Flutter plugin in `apple/tdlib_flutter_plugin` stages the XCFramework only for the native build job, and links it with CocoaPods. The pre-existing Dart `DynamicLibrary.process()` transport is then exercised on a **booted iPhone Simulator**: the real TDLib ABI must produce an authorization state. Another unsigned iPhone device `.app` is built separately.
- Both jobs produce ZIPs, upstream license, SHA256SUMS and exact-source provenance. GitHub Actions artifacts are available for seven days; no fake binary, Telegram credentials, production release tag, or Apple signing materials enter the build.

## How to start the workflow

Open [dyrakDGram GitHub Actions](https://github.com/biramentv-ux/dyrakDGram/actions), select **Official pinned TDLib Apple ABI and native developer previews**, and choose **Run workflow** on `main`.

Reproduce on macOS with Xcode and Homebrew, using distinct new absolute paths:

```bash
brew install cmake ninja gperf coreutils openssl@3
bash scripts/build_official_tdlib_apple.sh macos /tmp/new-macos-td-build /tmp/new-macos-td-out
bash scripts/build_official_tdlib_apple.sh ios /tmp/new-ios-td-build /tmp/new-ios-td-out
```

Failed compiler, linked XCFramework, native symbol, simulator, FFI or packaged smoke checks must fail the Apple native job. A green source-only Flutter test never substitutes for this validation.

## Native Xcode .xcarchive (review-only)

The Apple native workflow now explicitly opens the Flutter-generated `mobile/ios/Runner.xcworkspace` with `xcodebuild` and archives the **device-targeted Release Runner scheme** after building and staging the source-pinned official TDLib. The archive is created with `CODE_SIGNING_ALLOWED=NO`, inspected for the actual `Runner.app` and independently verified `Frameworks/libtdjson.framework/libtdjson`, and uploaded as `*-NOT-SIGNED-NOT-IPA.xcarchive.zip` with the exact commit SHA and SHA-256 checksum. It is a real Xcode archive for developer inspection, **not an installable iPhone IPA**, TestFlight build, App Store submission, or proof of physical-device testing.

To inspect the archive locally, extract the corresponding CI artifact ZIP on a Mac and open the resulting `.xcarchive` in Xcode Organizer. To regenerate a local Xcode workspace, use Flutter **3.50.1** and the following commands from the repository root. This intentionally regenerates uncommitted Flutter iOS scaffolding, reapplies the app's backup/privacy hardening and performs an audit before any build:

```sh
cd mobile
flutter create --platforms=ios --project-name dyrakdgram_mobile --org eu.dyrakarmy .
rm -f test/widget_test.dart
cd ..
python3 scripts/mobile_platform_config.py --platform ios
python3 scripts/mobile_platform_audit.py --platform ios
# Build and verify official TDLib separately with build_official_tdlib_apple.sh ios
# then stage ONLY that verified output before Flutter dependency resolution:
python3 scripts/stage_apple_tdlib_flutter.py \
  --source /absolute/new-ios-td-out \
  --mobile "$PWD/mobile" \
  --plugin "$PWD/apple/tdlib_flutter_plugin"
(cd mobile && flutter pub get && flutter build ios --release --no-codesign)
open mobile/ios/Runner.xcworkspace
```

The `--source` directory must be the independently hash-verified output from the official Apple TDLib build script. Opening the generated workspace without staging TDLib produces a UI-only preview, **not** a working Telegram client. Archive signing and IPA export are a separate owner-controlled process; see `scripts/sign_ios_ipa.sh`.

## Production security blockers

The historical upstream BeeWare example uses **OpenSSL 3.1.5**, a retired branch. It must be upgraded, source-hash pinned and independently security-audited; system zlib, SQLite and C++ runtime provenance must be resolved before distribution. All generated metadata explicitly includes `production_release_approved: false`, `apple_signed: false`, `third_party_dependency_audit_approved: false` and `physical_device_telegram_login_verified: false`.

The macOS app is neither notarized nor Developer-ID signed. The iOS device ZIP is not a valid signed IPA. Successful `getAuthorizationState` on macOS or Simulator is **not** proof of SMS/QR login, message exchange, Keychain persistence or real-device security. Two consenting test accounts, physical iPhone/macOS acceptance, privacy review, code signing and appropriate Apple distribution are separate release gates. See [native TDLib integration](NATIVE_TDLIB_INTEGRATION.md), [mobile release](MOBILE_RELEASE.md) and [device QA](DEVICE_QA_RELEASE_GATE.md).
