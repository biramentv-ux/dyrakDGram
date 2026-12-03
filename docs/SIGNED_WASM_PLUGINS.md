# Signed executable WASM plugins: desktop reference runtime

**Security status (source only, 2026-11-29):** this is a genuinely executable, opt-in, Ed25519-signed WebAssembly runner implemented for **Node.js 22 on Windows, macOS and Linux**. It starts every invocation in a separate, killable child process. **A separate signed pure-WASM Worker UI is now implemented in the browser and Tauri WebView**; it is independently verified via WebCrypto and requires explicit session-only consent. This Node process runner is still separate from that UI and is not the implementation used by it. The native Android/iOS Flutter apps now have a **separate pure-Dart WASD interpreter in a killable isolate**, subject to CI and physical device security gates; see [SIGNED_WASM_MOBILE.md](SIGNED_WASM_MOBILE.md) and [SIGNED_WASM_WEBVIEW.md](SIGNED_WASM_WEBVIEW.md). It is not a general exDesktop Python/.plugin/.elyx/.eaf loader. Real-device validation and an independent penetration test are outstanding. Do not advertise universal plugin compatibility.

## Supported executable ABI

Only `execution_kind: "wasm_pure"` with exactly one declared permission, `text.transform_local`, can execute. The module must be a WASM v1 binary (max 64 KiB) with **zero imports** (including no WASI), exactly two exports:

- `memory`: one internally declared non-shared WASM32 memory, minimum one page and declared maximum **at most 16 pages (1 MiB)**.
- `transform(input_ptr: i32, input_len: i32) -> i32`: input is UTF-8 written to offset 4096, max 1024 bytes. The function modifies/writes UTF-8 into the same memory starting at offset 4096 and returns the resulting byte length (0..4096).

No Telegram client handle, message database, authentication credential, network or filesystem APIs are imported into the WASM module. The caller is responsible for displaying the returned text for **manual review and insertion only**. This host does not send Telegram messages.

The child process has a default 1500 ms deadline (max 5000 ms), a restricted Node JS heap and a fixed maximum for WASM linear memory. The parent terminates it on timeout, permission revocation, signer/package revocation, replacement, or removal. This limits failure propagation but is **not** an independently certified kernel sandbox or comprehensive CPU/OS resource quota; do not assume malicious engine exploits are impossible.

## Build a compatible sample

Compile `examples/identity-transform.wat` with a trusted WAT compiler such as `wat2wasm`:

```sh
wat2wasm examples/identity-transform.wat -o identity.wasm
openssl genpkey -algorithm ED25519 -out publisher-private.pem
node scripts/sign_wasm_plugin.mjs examples/identity-transform.unsigned.json identity.wasm publisher-private.pem signed-manifest.json
```

**Never commit `publisher-private.pem` or distribute it with plugins.** Store it in an offline publisher-controlled location. The signing utility creates an Ed25519 signature covering canonical metadata and the exact SHA-256 payload hash. It displays the SPKI DER public key in base64 for separate host trust review.

Create a **local** `policy.json` trust policy from `shared/plugins/trust_policy.json`: explicitly set `allow_executable` to `true`, and add `trusted_signers[signer_key_id] = {"status":"trusted","public_key_spki_der_b64":"<reviewed SPKI base64>"}`. Never promote arbitrary package-embedded keys into trust. The repository default is fail-closed with an empty signer list and `allow_executable:false`.

Create a separate, **user-approved** `grants.json`:

```json
{
  "example-identity": {
    "platform": "linux",
    "package_version": "1.0.0",
    "payload_sha256": "<exact SHA256 in signed-manifest.json>",
    "user_opt_in": true,
    "capabilities": ["text.transform_local"]
  }
}
```

Use the real current OS name `windows`, `macos` or `linux`. The host rejects a grant for a different platform or version. Execute:

```sh
node scripts/run_signed_wasm_plugin.mjs signed-manifest.json identity.wasm policy.json grants.json "Тест за WASM"
```

Expected stdout: `Тест за WASM` (after verified Wasm execution, not a simulated response). If the signer, version, payload, consent or policy does not match, execution is denied.

## Lifecycle / revocation API

`SignedWasmRuntime` exports `install({manifest,payload})`, `run(packageId, text)`, `setGrants(grants)`, `revokeGrant(packageId)`, `updateTrustPolicy(policy)`, `revokePackage(packageId)`, `revokeSigner(signerId)`, and `remove(packageId)`. Each invocation rechecks its signature and grant. Revocation methods immediately kill active child processes. Installing another version requires a new matching grant and rejects replay/downgrade. The host must show explicit consent before creating/changing a grant.

Changes to the `policy.json` or `grants.json` files **do not magically propagate** into a running host; the embedding application must call the update/revoke API or restart. There is no online central revocation service. The isolated reference CLI runs one invocation and exits.

## Testing

Run `node --test tests/plugin_security.test.mjs tests/signed_wasm_runtime.test.mjs` on each OS. The tests sign fresh real WASM modules, exercise the child process, reject tampered signatures and permission mismatches, enforce a maximum declared memory and prove timeouts/revocations interrupt an infinite WASM loop. Cross-platform CI is required before accepting an OS target as source tested.

## Important exclusions

- The Tauri WebView and browser Telegram UI now have a separate signed zero-import WASM Worker-based text-transform manager, but it is **not** this Node child-process runtime and requires `platforms: ["web", ...]`. Native Flutter Android/iOS can execute **this narrow signed `wasm_pure` text ABI** via a separate WASD interpreter; exDesktop `.plugin`, `.elyx` and `.eaf` are not accepted or stored. Both runtime styles require independent security review.
- No dynamic JavaScript, Python, native code, shell, WASI, fetch, filesystem, automatic sending, Premium/Stars/payment bypass or unrelated plugin capabilities.
- Restrict payloads to trusted publishers even though signatures, bounds and a process boundary are enforced. Defending against future vulnerabilities requires timely runtime updates, origin/supply-chain review, and physical device tests.
