# Owner-controlled signing on five native platforms

**Status: the scripts can sign real, source-built TDLib apps ONLY after the publisher installs valid credentials on an authorized machine. No credentials are bundled or transmitted to GitHub. No signatures have been claimed in CI.**

## Windows
Use the existing scripts/Package-Windows.ps1 with -SigningCertificateThumbprint and -RequireSigned on a Windows machine with a trusted Authenticode/HSM signer and independently verified TDLib DLL.

## macOS
On the owner's Mac, configure a real Apple Developer ID Application signing identity in Keychain and a notarytool Keychain profile. Export locally the nonsecret profile labels APPLE_DEVELOPER_IDENTITY and APPLE_NOTARY_KEYCHAIN_PROFILE. Run:

    bash scripts/sign_notarize_macos.sh /abs/path/dyrakDGram.app /abs/new-output-dir FULL_MAIN_SHA YOUR_APPLE_TEAM_ID

The script verifies native TDLib, signs the embedded dylib and outer app, requires an actual Accepted notarization receipt, staples it, verifies Gatekeeper and code signatures, checks the Team ID and creates a hash-verified ZIP. It will refuse missing certificates or notarization.

## iOS
On an authorized Mac, install legitimate provisioning, Apple Developer Team and Xcode signing configuration. Independently stage the official source-built TDLib XCFramework in the local Flutter iOS plugin, create the hardened native iOS project, and configure an actual ExportOptions.plist. Set APPLE_EXPECTED_TEAM_ID locally. Run:

    bash scripts/sign_ios_ipa.sh /abs/ExportOptions.plist /abs/new-output-dir FULL_MAIN_SHA

The script builds a real signed IPA, checks the actual embedded dynamic TDLib dylib for a valid Apple signature, arm64 and TDLib exports, verifies the expected Team ID, and records SHA-256. No fake Runner.app ZIP is accepted.

## Android
Use a separate, owner-controlled release keystore outside the repository. Set locally ANDROID_RELEASE_KEYSTORE_PATH, ANDROID_RELEASE_KEY_ALIAS, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_PASSWORD and an independently verified ANDROID_EXPECTED_CERT_SHA256. Never put values in CI logs or command-line arguments. Run:

    bash scripts/sign_android_apk.sh /abs/unsigned-native-TDLib.apk /abs/new-output-dir FULL_MAIN_SHA

The script uses zipalign, apksigner with passwords supplied only by local environment variables, validates the real signer certificate fingerprint and the three TDLib JNI ABIs, and produces a signed APK with hashes. Google Play AAB/Play App Signing requires separate supported distribution.

## Linux
Use the owner-controlled private GPG signing key via local GPG agent or hardware token, and an independently trusted public keyring. Set LINUX_TRUSTED_GPG_KEYRING and LINUX_TRUSTED_GPG_KEYRING_SHA256 locally. Run:

    bash scripts/sign_linux_archive.sh /abs/app.tar.gz /abs/new-output-dir FULL_MAIN_SHA FULL_TRUSTED_UPPERCASE_GPG_FINGERPRINT

The script makes a detached signed archive and independently verifies the pinned keyring hash and full GPG signing fingerprint with gpgv.

## Web
No native code-signing certificate replaces verified HTTPS deployment, exact commit, CSP restrictions, integrity of TDWeb/WASM and physical browser live-login tests.

## Mandatory independent release gates

A real, validated OS signature is not equivalent to a secure independent dependency audit or physical Telegram login. The existing strict release gate still needs six cryptographically signed dependency reviews, owner-approved build artifacts for exactly the same SHA, real iPhone and Android device receipts and live two-account Telegram test-DC message delivery. The legacy/plugin and community feature release criteria must also pass. Read docs/PRODUCTION_RELEASE_VERIFICATION.md, docs/CONTROLLED_E2E.md and docs/DEVICE_QA_RELEASE_GATE.md. None of these signatures or QA receipts may be forged or derived from mocked CI output.

Never paste private Apple/Windows/Android/GPG keys, passwords, Telegram login codes or Telegram API hashes into chat, repository files or public CI artifacts.
