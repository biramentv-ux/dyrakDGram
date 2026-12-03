# Native Android/iOS signed WASM text extensions

**Status:** Flutter source implementation on the `mobile/` target with `wasd: 0.6.2` pure-Dart WebAssembly interpreter. Android and iOS build/test CI and physical-device QA are separate gates. **Do not report OS-sandbox certification or production device verification.** There is no release artifact yet.

## Runtime and ABI

Native Flutter no longer has to rely on a desktop Node binary, browser-only Web Worker or platform JIT to run the small extension subset. Both Android and iOS use **an isolated, killable Dart isolate** with WASD's pure-Dart interpreter. No WASI, host callbacks or imported functions are installed. Its sole admitted interface is signed `wasm_pure` with exactly `text.transform_local`, `memory` and `transform(inputPtr: i32, inputLength: i32) -> i32`. For compatible modules:

- WASM v1 binary 1..65536 bytes; one declared non-shared linear memory with maximum <=16 pages (1 MiB); no import section, tables, element section or start function.
- Input is UTF-8 at byte offset 4096, max 1024 bytes. Transform returns length 0..4096, with output at the same offset and decoded as strict UTF-8.
- Default hard stop after 1500 ms, maximum 5000 ms; the host kills the isolate on timeout, consent revocation, publisher revocation, chat/account change or screen close.
- Editor text only, never Telegram sessions/messages stored in the database, no explicit TDLib credentials or network capabilities. Results are displayed for review and inserted manually. Only the normal Send button can deliver.
- Packages and grants are memory/session-only. Refresh/relaunch/logout requires new opt-in. No account-dependent signed trust store is automatically populated.

## Signing and install

Build the compatible WASM from `examples/identity-transform.wat`, prepare a v2 manifest using `examples/identity-transform.unsigned.json`, with `platforms` containing `"android"` and `"ios"`, and sign with `node scripts/sign_wasm_plugin.mjs` using your offline Ed25519 private key.

Open Telegram authorized on the phone. Navigate to **Плъгини → 🔐 Подписани WASM плъгини**. Pick signed `.json`, `.wasm` and provide the **independently obtained** Ed25519 SPKI DER (base64) publisher public key. The app validates the exact canonical signed manifest, full SHA256 payload and Ed25519 signature, signer key fingerprint, host version, platform and capability. Both **publisher trust** and **version-bound local text capability** require separate checkboxes plus a final consent dialog. **A valid signature alone does not authenticate a publisher.** Compare the public key's SHA-256 fingerprint through another trusted channel.

In a chat, write a draft, tap the new WASM extension icon, choose an approved package, run it and examine the result. Tap **Вмъкни в редактора** if desired. Changing chats or draft while a plugin is executing denies insertion. Sending always requires an independent action.

Use **Отнеми разрешението**, **Блокирай издателя** and **Премахни** in the mobile manager. Revocations cancel active runs and invalidate outstanding signature checks. On logout or account switch all packages, publishers and grants are forgotten.

## Implementation boundaries

The isolate is within the Flutter process, **not a separate operating system sandbox** with separate app entitlements or syscall policy. A malicious WebAssembly engine vulnerability could escape the interpreter. The WASD dependency is newer and must undergo source provenance and independent fuzzing/security review before production. No WASI/environment/filesystem imports can be requested by a plugin, and native Python/DLL/JAR/DYLIB/JS and exDesktop `.plugin`, `.elyx`, `.eaf` are not accepted or stored. Premium/Stars/payment bypasses remain forbidden.

Host-side app code and Flutter plugins have ordinary Android/iOS permissions; isolate-based execution does not change OS app permissions. A malicious guest with a vulnerability is not proven contained by the Dart isolate. Resource limits on Dart heap, isolate internals and interpreter recursion are not equivalent to a strict OS cgroup limit; the timeout guarantees only termination of the isolated computation by the host process.

No iOS App Store packaging or entitlement sign-off, no signed Android APK/AAB, no physical Android/iPhone verification, and no live TDLib two-device authenticated E2E are claimed.

## Source CI

```sh
cd mobile
flutter pub get
flutter analyze
flutter test test/signed_wasm_plugins_test.dart
flutter test --coverage
```

The repository's `.github/workflows/mobile.yml` regenerates native scaffolds and compiles **unsigned debug** Android/iOS apps. Green source CI is necessary but not sufficient for release. Before production, test on actual physical Android/iPhone hardware: signing cross-runtime compatibility, cancellation during CPU loops, restarts, permission dialogs, memory pressure, backup/restore, OS app sleep, crash recovery and independent publisher identity verification. The feature remains `source_only` in the device evidence matrix until both physical platforms produce accepted receipts.
