# dyrakDGram localization and language packs

The app now supports **Bulgarian (bg), English (en), and Russian (ru)** in
**Windows/macOS/Linux (Tauri WebView), TDWeb browser mode, and Flutter
Android/iOS**. All translations are bundled offline. The current shared
catalogue contains **395 reviewed interface keys in each locale**.
These are three language packs, not a claim of worldwide language support.

## Select and remember your language

- **Desktop/Web:** Use the 🌐 language selector in the header. Selection is
  reflected immediately in visible application chrome, accessible labels,
  placeholders, Telegram sign-in prompts and signed WASM controls. A language
  preference is saved under the local, non-secret key
  `dyrakdgram.ui.language.v1` in the client's local WebView/browser storage.
  If storage is blocked, changes work for the active session.
- **Android/iOS:** Use the 🌐 language icon in the top app bar, then choose
  Български, English or Русский. The preference is saved using the OS-backed
  Flutter secure storage already used by this project. Material/Cupertino
  platform date/time UI uses Flutter's official localization delegates.
- **First run:** The UI checks the device/browser language. Supported regional
  variants (e.g. `en-US`, `ru-RU`, `bg-BG`) select their base language.
  Unsupported locales fall back to Bulgarian. Neither locale choice nor
  translations require Telegram authorization.

Language choice is a **UI setting**, not a Telegram account permission.
Switching languages never sends a TDLib request or reconfigures account
credentials.

## Architecture and exact files

- **Source of truth:** `shared/i18n/catalog.json`
- **Web / Tauri-generated pack:** `web/app/i18n_packs.js`
- **Flutter-generated pack:** `mobile/lib/i18n_packs.dart`
- **WebView/TDWeb translator:** `web/app/i18n.js` with stable source key,
  cached original text nodes, live locale changes and safe fallbacks.
- **Flutter translator:** `mobile/lib/app_i18n.dart` with `AppLanguage.t`,
  `I18nText`, persistent selection and `ValueListenable`.
- **Build and coverage audit:** `scripts/generate_i18n.py`,
  `tests/test_i18n.py`, `tests/i18n_browser.test.mjs`, and
  `mobile/test/app_i18n_test.dart`.

**Do not edit the two generated language packs by hand.** Edit the single
catalogue and run:

```sh
python3 scripts/generate_i18n.py
python3 scripts/generate_i18n.py --check
python3 -m unittest discover -s tests -p 'test_i18n.py'
node --test tests/i18n_browser.test.mjs
cd mobile && flutter test test/app_i18n_test.dart
```

Every catalogue entry supplies **exactly one BG, EN and RU string**.
The generator fails if a language is missing, a value is blank, a named
placeholder is altered, or generated Web/Flutter files are stale.
The HTML audit scans every visible hard-coded Bulgarian UI label and
`placeholder`, `aria-label`, `title` for catalogue coverage. These checks
run in Desktop, Mobile, and Browser CI, but are **not** a screenshot/device
proof that every runtime error of a third-party library is translated.

## Interpolation and privacy

For dynamic developer-owned messages use named placeholders and translate
**the fixed UI text only**:

Web:

```js
window.DyrakI18n.t('Да блокирам {signer} до приключване на сесията?', {
  signer: publisherId
})
```

Flutter:

```dart
AppLanguage.t('Да блокирам {signer} до приключване на сесията?',
  {'signer': publisherId})
```

Never use language packs to translate **Telegram message bodies, user drafts,
chat titles, profile labels, imported plugin names/manifests, private search
results or server-supplied text**. Web DOM translation explicitly excludes
those nodes and translates only catalogue-matching UI keys.
There are no network translation APIs and no code execution in language packs:
the Web and Dart language bundles are generated **data maps**, not packages
with arbitrary executable hooks.

All three locales preserve important safety statements: native TDLib and
device QA limitations, signed WASM trust/permission/revocation,
Ghost Mode limitations, message-send confirmation and simulated Stars status.

## Scope / limitations

The app's **own primary UI chrome** is translated and subject to static-label
coverage tests. Some uncommon dynamically composed status/error strings and
external TDLib/OS errors can still appear in their original language.
Third-party plugin content and actual Telegram conversations are deliberately
never modified. Full native-device language accessibility, font rendering,
line wrapping, keyboard semantics and screen reader audits remain a separate
physical QA task. A green language test is not a production security release.
