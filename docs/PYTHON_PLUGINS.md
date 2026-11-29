# User-authored Python plugins: restricted desktop text transforms

**Implementation status:** source implementation for the Tauri desktop app
(Windows/macOS/Linux), pending exact-commit CI and real-device/security review.
The browser (TDWeb) and Flutter Android/iOS cannot execute the desktop Python
process. They display no claim of Python runtime parity.

This feature is intentionally **not** the general Python interpreter, AyuGram
hook API, exDesktop `.plugin`/Elyx/EAF loader, or Telegram automation system.
The old exDesktop quarantine remains read-only and cannot be converted into
executing Python by switching on this option.

## Write a plugin

Create a UTF-8 `.py` file (at most 16 KiB). The first eight lines must have
the three literal comment headers:

```python
# dyrak-id: normalize-draft
# dyrak-name: Normalize Draft
# dyrak-version: 1.0.0

def transform(text):
    cleaned = text.strip()
    if cleaned.startswith("hello"):
        return cleaned.replace("hello", "Hi")
    return cleaned.upper()
```

A working example ships in
[`examples/python_plugins/normalize_draft.py`](../examples/python_plugins/normalize_draft.py).

The supported Python **syntax subset** consists of one function with the
exact signature `def transform(text)`, assignments to local variables,
`if/else`, `return`, strings, booleans, `+` for strings, simple
`==`/`!=` comparisons, `not`, `and`, `or`, and conditional expressions.
Allowed string methods: `upper`, `lower`, `title`, `capitalize`,
`casefold`, `swapcase`, `strip`, `lstrip`, `rstrip`, `replace`,
`startswith`, `endswith`. This is a deliberate **AST interpretation**:
the supplied code is never imported, compiled to bytecode, evaluated, or
executed as a Python module. Module imports, loops, functions calling other
functions, attributes besides the listed methods, decorators, dunder names,
file/network/process operations, native extensions and dependencies are
rejected. Source is AST-validated before it is installed.

## Install, grant, use, revoke

1. Install trusted **Python 3** on the desktop OS. The app invokes `python3`
   on Linux/macOS and `python` on Windows, with isolated `-I -S -B` flags.
   The Python interpreter is **not bundled** with the current desktop
   alpha package. An unavailable interpreter blocks import/run.
2. In the native desktop client, sign into your Telegram account and open
   **🐍 Потребителски Python плъгини**. Click **Импортирай .py плъгин** and
   choose the local file through the native file picker.
3. The application validates the AST in a trusted, isolated Python worker,
   stores the UTF-8 source in a local **profile-scoped** directory and checks
   its SHA-256 digest at every listing and run. A new import is **disabled**.
4. Select the plugin, read its metadata, grant only
   `text.transform_local` with explicit confirmation, and enter draft text
   in an open conversation. No chat history, media or TDLib credential is sent
   to the worker.
5. Click **▶ Обработи черновата** and confirm this *specific* execution. The
   result is shown for review. Click **Вмъкни в черновата** to insert; it is
   **never sent automatically**.
6. Use **Отнеми правото за обработка** to persistently revoke execution or
   **Премахни плъгина** to delete it entirely. When the native Telegram
   profile changes, the app must restart; its plugin directory is separate.
   Closing/logging out clears any decrypted frontend draft preview.

## Security & limitations

- The executable Python interpreter runs the **trusted** parser/AST evaluator
  in a separate operating-system process; **no untrusted plugin source code
  is executed** with Python `exec`, `eval` or imports.
- There is no arbitrary shell, file, network, desktop automation or Telegram
  API capability. Inputs are limited to 1024 Unicode characters / 4096 UTF-8
  bytes, sources to 16 KiB, outputs to 4096 characters, installed plugins to
  32, the AST to 160 nodes and depth 20, and each worker run to 2.5 seconds.
  No extra Python packages are installed or allowed.
- SHA-256 checks detect source changes; **SHA-256 is not a code-signing
  signature** and does not establish publisher identity. The picker and
  explicit consent are essential.
- Enable/disable grants are tied to the *local desktop profile*, not to a
  Telegram account ID. A different Telegram login reusing the same local
  profile inherits the grant, but the app still asks before **each** run.
  For sensitive account separation, use distinct profiles.
- The subprocess uses Python `-I -S -B`, bounded IPC and a kill timeout.
  This is **not** an independently certified OS-level sandbox, and does not
  protect against a compromised trusted Python interpreter. Real Windows,
  macOS and Linux security testing, provenance review and packaging review
  remain release prerequisites.
- This plugin runtime does not decrypt or persist Telegram messages, enable
  Premium/Stars, modify the network protocol, run exDesktop Python hooks,
  bypass privacy restrictions, or receive events automatically.

## Test commands

```bash
python3 -m unittest discover -s tests -p test_python_text_plugins.py
node --test web/app/app.test.mjs
cargo test -p dyrak-dgram python_plugins -- --test-threads=1
python3 scripts/generate_i18n.py --check
```

Always require CI on the exact PR head before merge; after merge require CI
on that exact main SHA before release. No DNS, live deployment, signing or
third-party Python runtime distribution is implied by this source change.
