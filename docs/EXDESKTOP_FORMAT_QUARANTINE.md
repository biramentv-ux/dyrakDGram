# exDesktop .plugin / .elyx / .eaf compatibility: inspect and quarantine

**Status (2026-11-29): metadata inspection and inert package management implemented in desktop Rust/Tauri and Flutter Android/iOS source. No executable plugin runtime. No physical-device verification.**

## Actual upstream formats

Verified against the [exDesktop repository](https://github.com/metawka/exDesktop), in particular `Telegram/SourceFiles/extera/extera_plugins.cpp`, `Telegram/SourceFiles/extera/python/exd_elyx.py` and `docs/sdk/exdesktop-plugins-skill.md`.

- `.plugin`: Python source containing literal `__id__`, optional `__name__`, `__version__`, and a `BasePlugin` class.
- `.elyx`, `.eaf` (also `.elyx.zip`, `.eaf.zip`): ZIP packages with root `refmap.yaml`, `refmap.yml` or `refmap.json`; a declared Python entrypoint `main.py` and `metainfo.yaml/yml/json` containing plugin identity.
- exDesktop actually executes Python and supplies Telegram/Android emulation hooks. **dyrakDGram does not execute any of those hooks.** Copying filename extensions alone would be misleading; this implementation checks the true structure without interpreting its scripts.

## Available in-app workflow

1. In the **desktop** Telegram session, open the **📦 exDesktop пакети** section, press **Импортирай пакет за проверка** and select an actual local package in the OS picker.
2. On **Android/iPhone Flutter**, open **Плъгини → Провери .plugin / .elyx / .eaf** after `getMe` has confirmed the logged-in account.
3. The inspector rejects invalid/oversized archives, checks metadata, computes a SHA-256 hash, then stores **only a quarantined copy** in that account's private application directory. It displays a **КАРАНТИНА** status and explicitly says **execution prohibited**.
4. List and remove entries using the plugin manager. Changing Telegram account or production/test network must not surface the previous account's entries.
5. Existing manually inserted JSON templates and separately consented **restricted desktop Python text transforms** are independent capabilities. Quarantined exDesktop packages never inherit Python permissions and are **never executed**. See [PYTHON_PLUGINS.md](PYTHON_PLUGINS.md).

No background send, file/network grants, Python module import, plugin hook registration, third-party Java UI integration, or native process spawning is permitted. No archive entry is extracted or executed.

## Limits and security defenses

- Package: 8 MiB max, Python source 512 KiB max. Elyx/EAF ZIP: 128 entries, max 16 MiB total unpacked, 64 KiB metadata per file. Native rejects symlinks, traversal, absolute Windows/Unix paths, case-insensitive duplicates and suspicious compression ratios.
- Minimum literal metadata `id` (safe ASCII identifier) and source/file-type validation; unsupported dynamic expressions are **not** evaluated. Complex YAML aliases and computed metadata are not supported and are rejected or left unspecified.
- SHA-256 digest labels the quarantined package. Hashing **does not prove publisher identity or trust**. These are not signed, approved or runnable plugins.
- The quarantine storage is separate for each native desktop profile and each verified mobile Telegram account and test/production network. Packages are inert files, not accessible to the messaging request transport.
- No direct source code reuse from GPL-3.0 exDesktop. Only publicly documented format details were independently implemented. The actual executable runtime and plugin sandbox remain a separate future project.

## What is NOT integrated

**No executable compatibility** with Python `.plugin` hooks or Elyx/EAF runtime, network/file permissions, imported Java/Android dependencies, AI auto-porting, Xposed hooks, signed marketplace, or an isolated plugin process. Do not mark the upstream `plugin_formats`, `plugin_sandbox`, `plugin_permissions` or `plugin_guard` as fully implemented. This work upgrades **format recognition** to `partial_source` only.

## Developer verification

```sh
cargo test --workspace -- --test-threads=1
node --test web/app/app.test.mjs
cd mobile
flutter pub get
flutter analyze
flutter test
```

All builds and signing are subject to the existing release gate, and require exact-merge-SHA CI plus physical-device evidence. No installed extension may be made executable by changing its stored metadata.
