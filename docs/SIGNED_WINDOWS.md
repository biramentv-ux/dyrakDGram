# Windows installer signing and native TDLib provenance

**The GitHub Alpha ZIP previews are unsigned and do not contain native TDLib.** This optional local packaging flow is a separate production gate, not evidence of a released, signed installer.

## Prerequisites

- Windows 11 x64, Rust 1.99.1, Tauri v1 CLI, Windows SDK (signtool.exe on PATH) and WebView2 build prerequisites.
- An independently built **official TDLib** directory containing trusted tdjson.dll and native dependency DLLs. Do not download random binaries from forums or mirrors.
- A SHA256 digest of the expected tdjson.dll from your trusted build chain.
- A valid, trusted Authenticode code-signing certificate already installed in the authorized Windows certificate store or configured hardware signing provider. The certificate private key must remain in the Windows/HSM provider, never in GitHub, PowerShell command arguments or the repository.

## Preflight only (no installer)

    powershell -ExecutionPolicy Bypass -File scripts/Package-Windows.ps1 -TdLibBinDirectory "C:\Trusted\TDLib" -ExpectedTdjsonSha256 YOUR_SHA256 -CheckOnly

The script checks the TDLib DLL, prints SHA256 for all staged native DLLs and exits without creating or signing an installer.

## Explicitly request signed release packaging

    powershell -ExecutionPolicy Bypass -File scripts/Package-Windows.ps1 -TdLibBinDirectory "C:\Trusted\TDLib" -ExpectedTdjsonSha256 YOUR_SHA256 -SigningCertificateThumbprint YOUR_CERT_THUMBPRINT -RequireSigned

The script runs the Rust tests, builds the NSIS installer, invokes Windows SDK signtool.exe with SHA256 and an RFC3161 timestamp server, verifies Authenticode status and the exact certificate thumbprint, and creates target/release/bundle/nsis/SHA256SUMS.txt.

## Security and release gates

- Never mark any artifact as signed merely because the signing command was requested; signtool and Authenticode verification must both succeed for every installer.
- In strict `-RequireSigned` mode the trusted TDLib SHA256 digest is mandatory; the pipeline fails closed without it.
- If the signing certificate is unavailable or unusable, -RequireSigned terminates with an error. Without -RequireSigned, output is labeled **UNSIGNED developer installer**.
- TDLib dependency DLLs must be verified and reviewed independently. The script prints a hash for each native DLL but verifying only tdjson.dll does not authenticate its entire dependency tree.
- Signing proves possession of a certificate, not software correctness. Native TDLib login/send/receive integration testing, malware scanning, WebView2 validation, clean-machine install/upgrade/uninstall checks and independent security audit remain mandatory.
- macOS DMG notarization, Linux distribution package signing and automatic updates are not covered by this Windows-only mechanism.
