# Mobile plugin entitlement / privacy audit

Source-level policy and tests: `scripts/mobile_platform_audit.py`. Run after Flutter generates the native scaffolds and `mobile_platform_config.py` patches them. This is a **source manifest audit, not a comprehensive permission-merge or device penetration test.**

## Android
- App backup and Android device-transfer extraction excluded, `allowBackup=false`.
- Cleartext traffic disabled, TDLib uses its own Telegram protocol, `INTERNET` allowed.
- Reject manifest permissions such as SMS read, global storage management, arbitrary APK installation, call log, UI overlays and accessibility-service privilege.
- Release must inspect the final **merged manifest** and the signed AAB/APK via `aapt2 dump` / `apksigner verify` on the actual distributable. Plugin dependencies can introduce permissions not visible in the source manifest.
- A package update across versions of `flutter_secure_storage` must undergo encrypted key migration testing. Test uninstall/reinstall, cloud restore, device transfer and backup settings. A passing static manifest check does not prove Keystore behavior.

## iOS
- No arbitrary ATS bypass or iOS file-sharing entitlement for app-private data.
- No unexpected network extensions, system extensions, iCloud containers, downloads write access or HealthKit entitlements.
- Native backup exclusion must be installed in Runner Swift on the TDLib and JSON-template storage directories. Confirm that the backup exclusion attributes are effective on a real device, including the UIScene implementation.
- The database encryption key is requested with Keychain `this_device` accessibility and no sync; real Keychain lifecycle/restore testing remains required.
- Production release needs `codesign --verify`, entitlement inspection via `codesign -d --entitlements :-`, TestFlight installation, iPhone accessibility tests, Apple privacy declarations, and app review.

## Plugin privacy boundaries
- v1 JSON templates are plain local **user text**, not arbitrary programs or a filesystem export tool. They are account-scoped and excluded from iOS cloud backup, but template files are **not independently encrypted**. Device-level at-rest encryption and app-private paths reduce risk, but may not satisfy stronger threat models.
- Imported text is untrusted, never HTML rendered, cannot request TDLib credentials and never auto-sends.
- Signed v2 `wasm_pure` text-transform packages have three independently implemented runtimes: desktop Node subprocess, browser/Tauri Web Worker, and now **Flutter Android/iOS pure-Dart WASD isolate**. Mobile grants require two explicit consents, are session-only and are invalidated at logout/chat change/revocation. The WASD isolate denies all guest imports, not a separate OS/kernel sandbox. Physical Android and iPhone tests, dependency security review and signed artifacts remain outstanding; see [SIGNED_WASM_MOBILE.md](SIGNED_WASM_MOBILE.md).
- Historical payment bypass, Spotify media download and unreviewed Python image-generation packages remain disabled. No Premium/Stars or music license rights can be locally forged.

Source code checks cannot certify any of: runtime App Store entitlements, physical encrypted storage access, malicious app IPC, real backup restore, battery use, storage migration, proprietary license compliance, or user privacy audit. Require human security review and physical E2E QA evidence prior to publishing.
