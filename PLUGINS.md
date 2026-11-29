# Plugin support in dyrakDGram

The historic plugin ideas listed in older revisions of this page were **not
functional Telegram payment, Stars, Premium or guaranteed Ghost Mode bypasses**.
Server-controlled Telegram privileges are not available to local extensions.

Supported extension mechanisms in source:

- **JSON text templates**: data-only, independently reviewed before manual
  insertion. No script execution.
- **Signed zero-import WASM text transforms**: opt-in, permission-gated,
  session-scoped, no Telegram send access. Device security review pending.
- **Custom Python `.py` text transforms on desktop**: restricted Python AST
  evaluator, manual grants, SHA-256 integrity, preview and manual insertion.
  Does **not** run arbitrary Python modules or third-party exDesktop hooks.
- **exDesktop `.plugin`/`.elyx`/`.eaf`**: inspection and inert quarantine
  only. No compatibility runtime is enabled.

See [Plugin integration contract](docs/PLUGIN_INTEGRATION.md),
[Custom Python guide](docs/PYTHON_PLUGINS.md) and
[Security model](docs/SECURITY_MODEL.md).

No claim of signed production packages, OS-certified sandboxing or
100% cross-platform feature parity is made without device/release evidence.
