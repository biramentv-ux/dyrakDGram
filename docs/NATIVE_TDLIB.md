# Official TDLib native dependencies

The desktop client uses the official TDLib JSON C API. Its binary library is dynamically loaded at runtime. This repository deliberately does not ship unofficial DLLs downloaded from untrusted mirrors.

## Reproducible native integration and provenance

See [NATIVE_TDLIB_INTEGRATION.md](NATIVE_TDLIB_INTEGRATION.md) for the official pinned Linux build and real native ABI smoke test, Android JNI binary allowlist/staging, and iOS signing blockers. **Published v0.5.0-alpha.1 archives do not contain these mobile native binaries.** The Linux native build is a separate developer artifact until all platform and real-device gates pass.

## Windows 11 x64

1. Build official TDLib from https://github.com/tdlib/td following its official CMake instructions. Obtain tdjson.dll and its runtime dependencies.
2. For development set DYRAKDGRAM_TDLIB_LIBRARY to the absolute path of tdjson.dll, then run cargo run -p dyrak-dgram.
3. For an NSIS installer run the trusted staging script from the project root, with a folder containing tdjson.dll and supporting native DLLs:

   powershell -ExecutionPolicy Bypass -File scripts/Package-Windows.ps1 -TdLibBinDirectory "C:\Build\tdlib\Release"

The script prints the SHA256 hashes, runs Rust tests, and launches Tauri v1 packaging. Use only a trusted binary and inspect any DLLs before packaging.

## Linux and macOS

Stage the official libtdjson.so or libtdjson.dylib, with the required native dependencies, under src-tauri/resources/tdlib/ before bundling. Runtime code resolves the registered Tauri resource paths, then checks the development resources directory and the system loader search path. Alternatively set DYRAKDGRAM_TDLIB_LIBRARY to the absolute path.

## Current limitations

CI performs compilation, unit tests and mocked TDLib UI tests. It does not ship or validate native TDLib and does not demonstrate successful login. A directly cargo-built executable is not a complete installer. API credentials come from my.telegram.org and are not baked into the binary.

A per-installation random salt and Argon2-derived key are used to encrypt the TDLib local database. The passphrase must be entered whenever the TDLib parameters are configured; it is not persisted. Losing the passphrase makes existing local TDLib data unrecoverable. The complete key handling and platform packaging still need independent security review.
