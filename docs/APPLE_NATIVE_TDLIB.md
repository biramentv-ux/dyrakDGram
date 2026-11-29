# Official Apple TDLib: macOS + iOS device and Simulator

**Status:** source-pinned native developer builds. Not approved for a signed or public production release. Build and real-device outcomes are proven only by successful CI and independent QA.

## Build implementation

The exact upstream TDLib revision and Git tree are taken from `mobile/native/tdlib.lock.json` (TDLib 1.8.71, commit `fb93d53452290a7d3baa471e0e527e2a81e3411d`). The script `scripts/build_official_tdlib_apple.sh` checks both, builds the real `tdjson` binary, and refuses missing Mach-O symbols, unsupported libraries or unexpected dynamic Homebrew dependencies.

- macOS: build a real `libtdjson.dylib` from pinned source, run the official JSON C API's `getAuthorizationState` without a Telegram account, stage the native library in Tauri's resources, build a `.app`, and repeat the native smoke against the packaged library. Runtime loading uses the existing `src-tauri/src/tdlib.rs` resource resolver.
- iOS: generate TDLib source on the host, build OpenSSL for device and Simulator using the upstream example patched at the exact pinned TDLib commit, compile both native `libtdjson.dylib` variants, and build an official-style `libtdjson.xcframework` using Xcode. The opt-in local Flutter plugin in `apple/tdlib_flutter_plugin` stages the XCFramework only for the native build job, and links it with CocoaPods. The pre-existing Dart `DynamicLibrary.process()` transport is then exercised on a **booted iPhone Simulator**: the real TDLib ABI must produce an authorization state. Another unsigned iPhone device `.app` is built separately.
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

## Production security blockers

The historical upstream BeeWare example uses **OpenSSL 3.1.5**, a retired branch. It must be upgraded, source-hash pinned and independently security-audited; system zlib, SQLite and C++ runtime provenance must be resolved before distribution. All generated metadata explicitly includes `production_release_approved: false`, `apple_signed: false`, `third_party_dependency_audit_approved: false` and `physical_device_telegram_login_verified: false`.

The macOS app is neither notarized nor Developer-ID signed. The iOS device ZIP is not a valid signed IPA. Successful `getAuthorizationState` on macOS or Simulator is **not** proof of SMS/QR login, message exchange, Keychain persistence or real-device security. Two consenting test accounts, physical iPhone/macOS acceptance, privacy review, code signing and appropriate Apple distribution are separate release gates. See [native TDLib integration](NATIVE_TDLIB_INTEGRATION.md), [mobile release](MOBILE_RELEASE.md) and [device QA](DEVICE_QA_RELEASE_GATE.md).
