# dyrakDGram v0.5.0-alpha.1 · Omnibus Developer Preview

**ЕКСПЕРИМЕНТАЛЕН ПАКЕТ ЗА РАЗРАБОТЧИЦИ. НЕ Е ГОТОВ ПРОДУКЦИОНЕН TELEGRAM КЛИЕНТ.**

Това издание обединява последните source-implemented интеграции за Windows, macOS, Linux, Android, iOS и браузър. GitHub Actions изготвя пакетите от **един и същ 40-символен Git SHA**, само след успешни Desktop, Android/iOS, Browser и CodeQL проверки за този SHA. Артефактите съдържат `SHA256SUMS` и машиночетим `RELEASE_MANIFEST.json` с ясно отбелязани ограничения.

## Какво съдържа

| Файл | Платформа | Реално съдържание и изисквания |
| --- | --- | --- |
| `dyrakDGram-v0.5.0-alpha.1-windows-X64-requires-TDLib.zip` | Windows x64 | Компилиран Rust/Tauri preview. Не е подписан NSIS installer, **няма tdjson.dll**. |
| `dyrakDGram-v0.5.0-alpha.1-macos-ARM64-requires-TDLib.tar.gz` | macOS ARM64 | Компилиран Tauri preview. Не е подписан DMG/app bundle, **няма libtdjson.dylib**. |
| `dyrakDGram-v0.5.0-alpha.1-linux-X64-requires-TDLib.tar.gz` | Linux x64 | Компилиран Tauri preview. Не е DEB/AppImage, **няма libtdjson.so**. |
| `dyrakDGram-v0.5.0-alpha.1-web-TDWeb.zip` | Browser | Статичен TDWeb + Emscripten Worker/WASM + приложението. Служи се по HTTPS/localhost; няма собствен dyrakDGram backend. |
| `dyrakDGram-v0.5.0-alpha.1-android-debug-NO-TDLIB.apk` | Android | **Debug build за разработчици**, без реално включена native TDLib. Няма гарантиран Telegram вход/чат; не е подписан production APK/AAB. |
| `dyrakDGram-v0.5.0-alpha.1-ios-unsigned-NO-TDLIB.zip` | iOS | Неподписан `Runner.app` за разработчици, **НЕ IPA**, не се инсталира нормално на iPhone, липсва native TDLib. Нужни са Apple certificate/provisioning. |

Имената на архитектурите за desktop отразяват GitHub runner architecture и могат да са различни при бъдещи CI матрици. Публикуването отказва липсващ, дублиран или неподписан с хеш пакет. GitHub автоматично прилага и source .zip/.tar.gz за точния Git tag.

## Интегрирани възможности в кода

- Официален TDLib JSON транспорт за настолни ОС, с отделни локални профили, български вход, 2FA, разговори, истории, чернови, търсене, реакции, препращане, редакция, изтриване и основни TDLib media действия.
- TDWeb браузърен клиент със self-hosted WebAssembly/Worker assets, без тайно прокси на Telegram сесии.
- Flutter Android/iOS GUI, FFI transport foundation, изолирани ключове/данни, ограничени текстови чатове и контрол на потребителските разрешения. **Нативните TDLib библиотеки трябва да бъдат изградени и включени отделно**.
- Ограничена подписана WASM плъгинова архитектура: Ed25519 publisher keys, точен SHA-256, `text.transform_local`, изрично съгласие, per-session grants, блокиране на ключ/пакет и принудително прекратяване.
  - Windows/macOS/Linux: desktop Node subprocess **референтна реализация**, не същата като UI.
  - Browser и Tauri WebView: zero-import WASM в killable Web Worker с ръчен preview/insert.
  - Flutter Android/iOS: WASD pure-Dart интерпретатор в killable isolate; без WASI/TDLib импорт; ръчен preview/insert.
  - **Не е независимо доказан OS/kernel sandbox.** Native Python/.plugin/.elyx/.eaf продължават само в карантина.
- Частично реализирани независими AyuGram/exDesktop-inspired настройки (маскиране на текст в интерфейса, филтриране на непрочетени, изключване на typing, брояч символи, потвърждение преди изпращане). Това **не е пълна функционална съвместимост** и не преодолява ограничения на Telegram сървъри.
- Офлайн Stars Security Lab симулации; **без отключване на платени сървърни права**.
- Ограничени JSON шаблони за съобщения, като реално изпращане изисква отделно натискане.

## Стартиране

**Desktop:** Изтегли архива за своята платформа, провери SHA256 и разархивирай. Осигури собствено независимо проверено официално изградено TDLib, сложи `DYRAKDGRAM_TDLIB_LIBRARY` с абсолютен път към native библиотеката, инсталирай Tauri/WebView2 зависимости, стартирай приложението и използвай тестов Telegram акаунт и лични API ID/hash. Виж [docs/NATIVE_TDLIB.md](NATIVE_TDLIB.md) и [docs/RELEASE_ALPHA.md](RELEASE_ALPHA.md).

**Browser:** Качи съдържанието на web ZIP на собствен HTTPS origin или го отвори от localhost уеб сървър. Не използвай `file://`, защото WASM Worker/CORS не са гарантирани. TDWeb изисква официални Telegram API данни и потребителски вход; сървърното поведение не е независимо E2E потвърдено.

**Android:** APK е единствено debug артефакт за проверка на Flutter GUI и WASM isolate. **Не приемай, че Telegram вход/чат ще работят**, докато Android native TDLib не е интегрирана. Не е за основен акаунт или публична дистрибуция.

**iOS:** ZIP съдържа неподписана `Runner.app`, не IPA/TestFlight. Не е готов за инсталиране на физически iPhone. Необходим е официален Apple signing и native TDLib.

## Защо все още не е Production Release

Липсва независимо валидиран **native TDLib end-to-end** login и доставка върху реални Windows/macOS/Linux/Android/iOS устройства; Android/iOS native TDLib bundling; подписани и notarized installers; мобилни секрети/backup review; независимо изследване на WASM интерпретатора и Web Worker permission model; notifications, calls, Secret Chats parity, всички 64 AyuGram/exDesktop функции и 105 исторически плъгини. Пълната strict release evidence проверка **умишлено отказва** без необходимите подписани доказателства от реални устройства.

## Контрол и проверка

Провери с `sha256sum -c SHA256SUMS` от директорията с архивите. `RELEASE_MANIFEST.json` съдържа всички 6 SHA256, броя байтове, точния Git SHA и предупреждения за ограниченията. Release publish отказва неочакван файл или липсващ артефакт. Не съществуват обещания за 100% feature parity или за сигурност на произволни трети плъгини.

Сорс и граници: `docs/SIGNED_WASM_MOBILE.md`, `docs/SIGNED_WASM_WEBVIEW.md`, `docs/SIGNED_WASM_PLUGINS.md`, `docs/PLUGIN_INTEGRATION.md`, `docs/MOBILE_RELEASE.md`, `docs/BROWSER_APP.md`, `docs/SECURITY_MODEL.md`, `docs/DEVICE_QA_RELEASE_GATE.md`.

**Бележка:** Това е исторически release документ. Настоящият клон на проекта не декларира общ лиценз. Третите библиотеки запазват собствените си лицензи. Независим проект, не е официален Telegram клиент.
