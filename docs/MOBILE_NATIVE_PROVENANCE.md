# Native TDLib provenance and distribution gate

## Official source pin

The source is `tdlib/td` version 1.8.71 at commit
`fb93d53452290a7d3baa471e0e527e2a81e3411d` and Git tree
`a68892e64aee52e4722f6921489bfb880af827dd` (verified from official
GitHub history on 2026-11-29). Lock: `mobile/native/tdlib.lock.json`.

A pinned Git commit/tree **is not** a SHA-256 of any binary. Native binary hashes
must be calculated from independently built artifacts. We do **not** claim
reproducible binaries, license approval or a complete third-party dependency
audit simply because a source commit is pinned.

## Android JSON interface

Use **only** official `tdlib/td` sources (not unofficial binary downloads).
On a machine with Android SDK/NDK and build dependencies:

```sh
scripts/build-tdlib-android.sh /absolute/isolated/build-dir
# Follow the printed pinned official Android JSON build instructions.
# Copy the compiled libtdjson.so and linked .so dependencies into:
# mobile/native/android/jniLibs/arm64-v8a/
# mobile/native/android/jniLibs/armeabi-v7a/
# mobile/native/android/jniLibs/x86_64/
python3 scripts/mobile_tdlib_audit.py \
  --android-jni mobile/native/android/jniLibs \
  --out mobile/native/audit-android.json
```

This script verifies ELF machine architecture, required exported TDLib symbols,
all required ABIs and cryptographic hashes. It fails if ANY architecture is
missing. Audit packages may be copied to generated Flutter
`android/app/src/main/jniLibs` only after this check. Keep the binary hashes
and SBOM **with the exact signed release**, never pretend source-only CI did
native verification.

Review actual versions, hashes and license obligations for OpenSSL, zlib,
SQLite and the Android C++ runtime. The source lock intentionally lists these
as UNRESOLVED until inspected, to avoid inventing SBOM facts.

## iOS and Runner linkage

Build the matching pinned TDLib for iOS device arm64 and the required simulator
architectures. After linking the library in Xcode, verify the **actual Runner
executable**, not just the static library:

```sh
python3 scripts/mobile_tdlib_audit.py \
  --ios-runner /absolute/path/Runner.app/Runner \
  --out mobile/native/audit-ios.json
```

On macOS this checks Mach-O and externally visible
`td_create_client_id`, `td_send`, `td_receive` symbols via `nm -gU`.
A successful binary check still does not establish runtime login or compliance.
The iOS app may require an Xcode `-Wl,-exported_symbols_list` configuration
and a retained linkage to avoid removal of symbols needed by
`DynamicLibrary.process()`. Run the built app on a real iPhone to prove this.
Never commit Apple signing identities, passwords or Telegram credentials.

## Security and delivery checklist

- [ ] Document exact Android SDK, NDK, OpenSSL, SQLite, zlib and C++ runtime
  versions and their independently verified SHA-256. Scan pinned source and
  binaries for vulnerabilities, and complete human license review.
- [ ] Validate TDLib and transitive native library hashes for each ABI.
- [ ] Disable Android backups for TDLib files and encrypted key preferences;
  verify uninstall/restore on a physical Android device.
- [ ] Set iOS Keychain non-migratable accessibility; validate first launch,
  background, device lock, uninstall/reinstall and iCloud recovery.
- [ ] Run controlled real-device TDLib login and sender+receiver E2E delivery.
- [ ] Produce signed APK/AAB and IPA from *exact* audited and pinned inputs.

No real device tests have been run by this source-only automation.

The generated Flutter platform scaffolds are security-hardened by `scripts/mobile_platform_config.py`. Android sets `allowBackup=false`, data-extraction rules for cloud/device transfer and `usesCleartextTraffic=false`. iOS registers a restricted `excludeFromBackup` channel to set `URLResourceValues.isExcludedFromBackup` for TDLib data directories under application support. This must pass actual Android/iPhone install/backup tests before production approval.

**Fail-closed build policy:** the Android source-checkout helper refuses to launch an Android native build until OpenSSL, zlib, SQLite and the C++ runtime have reviewed, non-placeholder versions and SHA-256 hashes. The official Android example's OpenSSL 1.1.1 default must **not** be used in production. The native binary audit additionally inspects ELF `DT_NEEDED` shared dependencies so an unbundled dependency is not silently accepted. iOS review must inspect the actual linked Runner image.

Flutter 3.41+ uses UIScene by default. The generated Swift hardening step now registers the restricted backup-exclusion FlutterMethodChannel in `didInitializeImplicitFlutterEngine` using `engineBridge.pluginRegistry.registrar(...).messenger()`. Older AppDelegate registration is supported only for legacy templates; unexpected changes fail the build instead of silently disabling data protection. <https://docs.flutter.dev/release/breaking-changes/uiscenedelegate>

The current Android minimum API for the Flutter secure-storage implementation is **24**, not the earlier experimental 23. When upgrading flutter_secure_storage from v9 to v11 on an existing device, migrate through v10 first to preserve legacy encrypted key material; the physical-device migration test is a release blocker.
