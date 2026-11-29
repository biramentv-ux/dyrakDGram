# Native TDLib integration: proof, staging and release blockers

## Confirmed (November 29, 2026)

The published `v0.5.0-alpha.1` GitHub release contains six developer packages but **not an installable, native TDLib-enabled and signed client on all six targets**. The official TDLib source pin in `mobile/native/tdlib.lock.json` is verified against upstream TDLib commit `fb93d53452290a7d3baa471e0e527e2a81e3411d` and Git tree `a68892e64aee52e4722f6921489bfb880af827dd`. This verifies the **source reference**, not any binary's provenance.

The official pinned TDLib source exports BOTH old desktop `td_json_client_*` and new mobile `td_create_client_id` / `td_send` / `td_receive` functions. This was checked from the source at `td/telegram/td_json_client.h`. Desktop legacy ABI is marked for future removal by upstream TDLib 2.0.0 and needs migration before then.

## Full client matrix: Windows, macOS, Linux, Android, iOS and Web

See [all-platform TDLib/TDWeb native integration](ALL_CLIENTS_NATIVE_TDLIB.md). The official C JSON TDLib is compiled independently for five native operating systems with testable loaders and GUI bundles. The web client uses the official TDWeb/WebAssembly runtime and is **never** given an unsafe native DLL loader. The new Windows and Android developer workflows compile pinned real TDLib sources and check binary exports, APK/NSIS bundle content, and emulator/authorization-state startup. No unsigned preview, mock TDLib test or source-only workflow proves a real Telegram session; the release gate is still closed.

## Linux x64: build and verify the REAL official shared library

`scripts/build_official_tdlib_linux.sh` makes an independent TDLib checkout of **exactly** the repository's source-pinned commit, checks its Git tree, builds the `tdjson` CMake target with system OpenSSL 3, checks all seven old/new desktop/mobile JSON ABI exports, checks dynamic dependencies and executes:

```sh
python3 scripts/tdlib_native_smoke.py --library /absolute/path/libtdjson.so --timeout 30
```

The smoke test calls the real official native JSON API, sends `getAuthorizationState`, and validates that a genuine TDLib authorization-state response arrives, without using account credentials. It **does not log in** or send messages.

After `cargo build --release -p dyrak-dgram`, the script creates a portable Linux x64 **developer** archive containing `dyrak-dgram`, `tdlib/libtdjson.so`, the upstream Boost 1.0 license, provenance JSON, a shell launcher setting `DYRAKDGRAM_TDLIB_LIBRARY`, and SHA256SUMS. System OpenSSL/SQLite/zlib/C++ dependencies are dynamically linked; inspect with `ldd` and install appropriate vendor OS packages. Neither app nor package is signed.

This build runs via `.github/workflows/native-tdlib-linux.yml` on changes to the official native TDLib build integration or through manual **Actions → Pinned official TDLib Linux native ABI + executable preview → Run workflow**. Its GitHub Actions artifact is **not** a signed GitHub Release and is not automatically promoted. If CI fails, do not state the native binary was built or tested.

For local reproducibility after installing the toolchain/TDLib build dependencies on Linux x64:

```sh
cargo test --workspace -- --test-threads=1
cargo build --release -p dyrak-dgram
bash scripts/build_official_tdlib_linux.sh /absolute/new-empty-tdlib-workdir
```

This validates actual ABI startup, **not** a real Telegram account or physical-device E2E test. All feature parity and signed installer gates remain unchanged.

## Android: strict JNI staging when official binaries ARE supplied

Native Android `NativeTdTransport` already loads `DynamicLibrary.open('libtdjson.so')`. The Flutter debug APK did not include native `libtdjson.so`. A new, strictly opt-in staging tool `scripts/stage_android_tdlib.py` injects an **externally built and reviewed** JNI set into generated Flutter Android project resources, but **only** after the repository's native ABI/executable/export/NEEDED audit and independently supplied SHA-256 allowlist.

Expected trusted directory structure:

```text
/trusted/tdlib-android/
  arm64-v8a/libtdjson.so
  armeabi-v7a/libtdjson.so
  x86_64/libtdjson.so
  # add independently reviewed .so runtime dependencies to each ABI as needed
```

The JSON allowlist must have exactly `schema_version`, `source_revision`, `source_git_tree`, `native_sha256`, where `native_sha256` maps every relative `ABI/name.so` to its independently verified lowercase 64-character SHA-256. Copying a claimed SHA-256 from the same untrusted download **does not establish official provenance**. The staging script rejects extra files, symlinks, missing ABI, unpinned names/hashes, wrong ELF machine, missing official exports and unbundled shared dependencies, and **never silently overwrites existing JNI content**.

```sh
cd mobile
flutter create --platforms=android,ios --project-name dyrakdgram_mobile --org eu.dyrakarmy .
cd ..
python3 scripts/mobile_platform_config.py --platform android
python3 scripts/mobile_platform_audit.py --platform android
python3 scripts/stage_android_tdlib.py \
  --source-jni /trusted/tdlib-android \
  --allowlist /trusted/android-tdlib-hashes.json \
  --mobile mobile
cd mobile
flutter pub get
flutter test
flutter build apk --debug
```

A resulting debug APK now **contains the supplied native TDLib binaries** if the staging checks succeeded; that is a genuine build-time integration path, not proof of working Telegram login. The script emits `TDLIB_STAGING_AUDIT.json` listing exact files and hashes with `production_release_approved: false`. Do **not** publish as a signed production release. The optional `--require-production-approval` deliberately rejects the current native lock because external dependencies including OpenSSL, SQLite, zlib and the C++ runtime still lack independently approved pinned versions/hashes.

The Android JNI libraries are **not** committed or automatically downloaded by regular CI; this prevents silent shipment of unknown native binaries.

## New opt-in Apple source build (macOS + iOS + iOS Simulator)

See [official pinned Apple TDLib native developer previews](APPLE_NATIVE_TDLIB.md).
A separate Apple GitHub Actions workflow now compiles the pinned official TDLib source for macOS and both Apple iOS targets, checks Mach-O JSON API exports, stages the iOS XCFramework via a local Flutter linker plugin, and executes a real iPhone Simulator native authorization-state test without Telegram account credentials. The native macOS library is bundled in Tauri's app resources and smoked after packaging. No signing, notarization, physical-device E2E or production third-party dependency approval follows from source-build evidence. Existing source-only Apple preview remains a separate path.

## iPhone / iOS

The Flutter iOS C ABI expects the official TDLib JSON symbols linked into the signed app image, not merely a `.dylib` downloaded at runtime. A complete deliverable requires a verified compiled static TDLib/native dependency set for Apple device ARM64, explicit Xcode linker integration, Apple Developer Team signing and provisioning, entitlements and privacy review, `codesign --verify`, IPA/TestFlight distribution, plus physical iPhone tests. **No Apple signing identity or physical device is available to the repo's generic CI**, and neither is invented or bypassed by this change. The existing iOS unsigned ZIP is **not** a valid signed iPhone IPA.

## Mandatory signed APK and signed iOS IPA verification

`scripts/check_signed_native_mobile.py` is a **verifier**, not a signer. It refuses an Android APK lacking official `libtdjson.so` in ALL three required ABI folders, checks the actual ABI/ELF exports/transitive dependencies via `scripts/mobile_tdlib_audit.py`, executes Android SDK `apksigner verify --verbose --print-certs` and matches the certificate SHA256 **against an independently supplied publisher pin**.

For a reviewed and signed Android release candidate (on a build host with `readelf`, `apksigner` and Android SDK installed):

```sh
python3 scripts/check_signed_native_mobile.py \
  --platform android \
  --artifact /trusted/app-release.apk \
  --commit EXACT_40_HEX_GIT_SHA \
  --expected-android-cert-sha256 EXACT_INDEPENDENTLY_VERIFIED_64_HEX_CERT_SHA256 \
  --output /trusted/android-signature-verification.json
```

For a real Apple Developer Team-signed device IPA, run on **macOS with `codesign` and `nm`**:

```sh
python3 scripts/check_signed_native_mobile.py \
  --platform ios \
  --artifact /trusted/Runner.ipa \
  --commit EXACT_40_HEX_GIT_SHA \
  --expected-apple-team-id INDEPENDENTLY_VERIFIED_10_CHARACTER_TEAM_ID \
  --output /trusted/ios-signature-verification.json
```

The iOS verifier rejects the v0.5.0-alpha.1 `Runner.app` ZIP because it is **not** a signed IPA, requires `Payload/Runner.app/embedded.mobileprovision`, verifies the app's actual OS signature, requires the expected Apple Developer Team, and inspects the `Runner` Mach-O exports for all three modern TDLib JSON symbols. Archive path traversal, symlinks and oversized entries are rejected.

Even a successful **real** OS signing + native-linkage verification produces evidence explicitly marked `production_release_approved: false` and `physical_device_qa_verified: false`, because credentials, two-device Telegram E2E, real signed physical-device receipts and an independent security review remain separate gates. The standalone verifier never adds secrets, fakes signatures or writes into the published v0.5.0-alpha.1 tag.

## Real device release criteria

Two independently controlled Telegram test-DC accounts must authenticate and exchange a unique test message with both sender and receiver evidence on **actual** devices. Use `docs/CONTROLLED_E2E.md`, `docs/DEVICE_QA_RELEASE_GATE.md` and `scripts/release_gate.mjs --release`. Signed physical QA reports, independently reviewed dependencies and valid installer signatures are required. Browser worker, Dart isolate and any WASM guest security restrictions also still require an independent review.

**Never** mark mobile native builds as production ready merely because `flutter analyze`, mock transport tests or a debug APK build passed.
