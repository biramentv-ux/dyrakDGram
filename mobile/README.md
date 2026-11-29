# dyrakDGram Mobile (Android + iOS)

**Status: engineering preview, NOT a release, NOT verified with a real Telegram account.**

This folder contains a shared Flutter client with the official TDLib JSON C API (the modern `td_create_client_id`, `td_send`, `td_receive` entry points). Unlike a web wrapper, Telegram state and transport are native and the UI never fabricates chats.

## Current feature scope

- Telegram API ID/hash entry, separate production/test DC data directories and random per-environment database keys in iOS Keychain / Android encrypted storage.
- Official TDLib phone, login code, 2FA password, email code and new-account flow.
- Chat listing, local chat-title search, unread badge, history/older-page loading, connection status, live incoming text updates and outgoing text send.
- Typed 64-bit numeric IDs and TDLib action requests for reply, edit, delete, forward to a loaded chat, reactions, typing, in-chat search, Saved Messages lookup and file download. These are code paths; Telegram-server behavior remains unverified.
- iOS device-only Keychain accessibility, encrypted Android preferences and a strict native dependency provenance checker.
- Isolation of TDLib blocking receive from the Flutter UI with a worker isolate.
- Mocked unit tests for authorization, message handling, database key separation and error handling.

**Not yet complete:** cross-platform binary linking and on-device smoke tests, working media capture/preview, voice/video calls, push/background notifications, simultaneous accounts, network reconnect torture tests, secret chat UX, all Telegram features, security audit, app-store signing. This is not 100% feature or test coverage.

## Apple Simulator and macOS developer build artifacts

A separate GitHub Actions workflow can now **create and boot an actual iOS Simulator**, install/launch the Flutter UI, and upload a simulator `.app` ZIP alongside an unsigned iPhone `.app` build. The independent macOS runner packages a Tauri `.app`. These remain **NO-TDLIB, unsigned developer previews** and are not signed IPAs or notarized Mac apps. [Instructions, exact artifacts and limitations](../docs/APPLE_SIMULATOR_PREVIEW.md).

## Generate native Android and iOS project files

Install Flutter 3.50.1, Android SDK and (for iOS) Xcode on macOS. This project uses the official standalone Material UI package introduced with modern Flutter.

```sh
cd mobile
flutter create --platforms=android,ios --project-name dyrakdgram_mobile --org eu.dyrakarmy .
rm -f test/widget_test.dart # generated Flutter example refers to MyApp
flutter pub get
flutter analyze
flutter test --coverage
```

`flutter create` is used so native templates track the installed, supported Flutter SDK. The generated `android/` and `ios/` folders are intentionally not checked into this preview. Regenerate them in the build environment and audit all changes before a signed distribution.

## Android native dependency gate

Build official TDLib JSON for Android using https://github.com/tdlib/td/tree/master/example/android , pinning a reviewed TDLib commit and capturing binary SHA-256 and licenses. Place `libtdjson.so` (and its required dependency libraries) into generated `android/app/src/main/jniLibs/<abi>/` for all supported ABIs. Confirm `td_create_client_id`, `td_send` and `td_receive` exports. Do not substitute arbitrary downloaded binaries or silently build an APK lacking TDLib. Disable Android Auto Backup for TDLib database/key material and test clean reinstall, restore and logout behavior.

Only then: `flutter build appbundle --release` or `flutter build apk --release`. Signing/Play Console enrollment is separate.

## Opt-in official TDLib iOS Simulator and device linking

The project now contains [source-pinned native Apple TDLib build/verification](../docs/APPLE_NATIVE_TDLIB.md), including an iOS XCFramework staging plugin and an integration test that runs real TDLib from an Xcode Simulator. Normal Flutter builds still do not contain native TDLib; the dedicated workflow must build, verify and stage the XCFramework. Neither path is an App Store IPA or verified with a real Telegram account.

## iOS native dependency gate

Build official TDLib for iOS arm64 and simulator, signed for the correct targets, with an audited toolchain. Link its exportable C JSON symbols into the generated Runner app; `DynamicLibrary.process()` must resolve `td_create_client_id`, `td_send` and `td_receive`. Static linking without exported symbols will fail. Add the correct XCFramework/framework and required system dependencies in Xcode; do not ship the stock scaffold without TDLib. Confirm runtime dynamic symbol lookup on a **real iPhone** and simulator, including device reboots and application termination.

Then archive/sign with an Apple Developer identity and complete TestFlight/App Store checks. `flutter build ipa` alone does not validate Telegram connectivity or security.

## Important behavior

The app reads the Telegram API ID and hash from the user on each initialization and does not save them in app preferences. It generates a 32-byte local database key once per environment and stores it via `flutter_secure_storage`. Storage persistence must be tested on real iOS and Android hardware. Uninstall/Keychain restore behavior varies by platform. Never commit API credentials, database keys, session files or test phone codes.

New mobile CI checks only compile/analyze/test source with mocked TDLib. A passing CI check proves neither the presence of official native TDLib libraries nor real message delivery. See `docs/MOBILE_RELEASE.md`.

For exact pinned upstream commit, SHA-256 binary audit and provisional SBOM generation, see [Native provenance](../docs/MOBILE_NATIVE_PROVENANCE.md).

Platform scaffolds must be hardened **after** `flutter create` and **before** any build: `python3 ../scripts/mobile_platform_config.py --mobile . --platform all` from `mobile/` (or `python3 scripts/mobile_platform_config.py` from repository root). Android backup is disabled; an iOS native method channel explicitly excludes TDLib directories from iCloud backup. The app refuses iOS TDLib initialization if exclusion fails. This is a code safeguard, **not** a completed backup/uninstall audit on physical devices.

## Безопасни плъгини за iOS и Android

На екрана за разговори натисни **Плъгини**, импортирай JSON от системния файлов диалог и включвай/изключвай всеки пакет. В разговора бутонът **Шаблони** вмъква избран текст в редактора **без автоматично изпращане**. Използва се същата строга data-only схема като в настолната версия (32 KiB, 32 пакета, 24 шаблона, 4096 знака). Данните и настройките се пазят отделно за Telegram production/test DC. Импортът не изпълнява скриптове. Това е изходен код за преглед; реални iOS/Android устройства и екранни сценарии още трябва да бъдат проверени. Оригиналните 105 плъгина не са интегрирани.

Dependency compatibility: `file_picker 13.4.1` is paired with `flutter_secure_storage 11.2.0`; Android uses the modern AES-GCM/Keystore-backed default, and iOS retains this-device-only Keychain accessibility. Minimum Android API is now 24. The secure-storage 9.x → 11.x migration must be validated against existing test sessions through the documented v10 migration path; users must **not** silently lose an encrypted TDLib database key.

**Cross-account isolation (source behavior):** JSON plugins now load only after a successful account-specific TDLib `getMe` response, into `extensions/templates/<test|production>/<numeric Telegram account ID>/`. Old getMe replies cannot activate a different account's templates after logout. They remain entirely absent until the current account is verified. The iOS backup-exclusion channel also marks the extensions directory as excluded. Older pre-account-scope template data stays in the legacy environment folder and is **not automatically imported or exposed** to a new account. Physical-device profile-switch and backup tests remain required.

## Built-in Stars Payment Security Lab

Tap the stars icon in the toolbar to run isolated payment-flow scenarios **locally, without logging in or contacting Telegram**. The successful-payment scenario changes only an in-memory test order; it never creates real Stars, contacts seller bots or unlocks paid Telegram content. Dart model and widget tests are at `test/stars_payment_security_lab_test.dart`, sharing fixtures with desktop. See [full security lab contract](../docs/STARS_PAYMENT_SECURITY_LAB.md). This feature does not imply that native mobile Telegram messaging or physical-device QA is complete.

## Community messenger enhancements

The chat list exposes an **AyuGram / exDesktop settings** section: session-only local text masking for screen sharing, unread-only chat filter and confirm-before-send. The message composer shows a Unicode-aware counter and masks input while local redaction is enabled. This does **not** prevent system-level screen recording or provide full AyuGram Ghost Mode. See [cross-platform scope and limitations](../docs/AYUGRAM_EXDESKTOP_INTEGRATION.md).

## One-shot scheduled messages

The message composer has a calendar action with native Flutter date/time selection and a second confirmation before a scheduled send. Its options are validated and delivered to official TDLib; no local task retries or hidden sends are installed. Requires a working native TDLib client and an authorized chat. See [64-feature release matrix](../shared/community_feature_matrix.json).

## Opt-in credential safety warning

The settings include a local-only draft check for common API token and password patterns. When enabled, flagged text requires an extra confirmation before normal or scheduled send. The displayed warning **never includes the matched secret**. No storage or telemetry is added. This is heuristic assistance, not a complete credential scanning product.

## Inert third-party plugin quarantine

After verified Telegram authorization, use **Плъгини → Провери .plugin / .elyx / .eaf** to inspect file structure, view account-scoped SHA-256 quarantine entries and remove them. Python and Elyx code is not executed, and no Telegram hooks are installed. See [format details](../docs/EXDESKTOP_FORMAT_QUARANTINE.md).

## Native TDLib integration

The regular developer APK does **not** bundle `libtdjson.so`. To build an Android developer APK with externally compiled and independently reviewed official TDLib JNI binaries, generate the Android scaffold, run `scripts/mobile_platform_config.py`, then use `scripts/stage_android_tdlib.py --source-jni ... --allowlist ...` and rebuild. The staging tool audits all three ABIs and dependencies and refuses unknown inputs. This is not an automatically approved release or verified real-device login. A signed iOS IPA still requires linked native TDLib, Apple team signing and physical device evidence. See [native TDLib build/staging instructions](../docs/NATIVE_TDLIB_INTEGRATION.md).

## Native Android/iOS signed WASM text extensions

The Flutter app now contains a signed, zero-import `wasm_pure` text transformation manager and runs admitted modules using the pinned pure-Dart WASD interpreter in a **killable Dart isolate**. Choose a signed `.json` manifest, matching `.wasm` and Ed25519 SPKI public key; verify the displayed key fingerprint independently, grant signer trust and `text.transform_local` in two distinct consent controls. Execution runs only on the current message draft and requires a second click to insert into the editor. Revocation/logout/chat switch terminate running isolates. No code is granted Telegram credentials or arbitrary OS imports. This is not a certified kernel sandbox. For test, ABI and release blockers see [signed mobile WASM](../docs/SIGNED_WASM_MOBILE.md). Native TDLib device QA is still outstanding.
