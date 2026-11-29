# Официална Telegram TDLib за всички платформи на dyrakDGram

Цел: **реална нативна библиотека TDLib** в инсталационните пакети за Windows, Linux, macOS, Android и iOS. **Уеб браузърът използва TDWeb/WebAssembly**, а не `tdjson.dll` или `libtdjson.so`, понеже браузърният sandbox не поддържа обичайното зареждане на нативни динамични библиотеки.

## 6 клиента и къде се компилират

| Клиент | Реална библиотека / runtime | CI компилация | Проверка | Релийз |
| --- | --- | --- | --- | --- |
| Windows x64, Tauri | `tdjson.dll` | `native-tdlib-windows-android.yml` с Visual Studio, фиксиран vcpkg | 7 официални ABI символа, реален `getAuthorizationState`, NSIS инсталатор | Неподписан developer preview |
| Linux x64, Tauri | `libtdjson.so` | `native-tdlib-linux.yml` | ELF символи, зависимости, `getAuthorizationState` | Неподписан developer preview |
| macOS, Tauri | `libtdjson.dylib` | `native-tdlib-apple.yml` | Mach-O ABI, вътре в `.app`, реален C JSON smoke | Неподписан, ненотаризиран |
| Android Flutter | `libtdjson.so` за `arm64-v8a`, `armeabi-v7a`, `x86_64` | `native-tdlib-windows-android.yml` | ELF ABI + NEEDED, хешове, всички ABI в debug APK, истински FFI на Android Emulator | Debug пакет, без гаранция за продукционна сигурност |
| iOS Flutter | `libtdjson.xcframework` за iPhone и Simulator | `native-tdlib-apple.yml` | Mach-O ABI, CocoaPods и реален FFI в iOS Simulator | Неподписан `.app`, не IPA |
| Web TDWeb | `tdweb@1.8.0` JavaScript + WASM/Worker | `browser.yml` и Pages/GHCR gate | реално стартиране на TDWeb/WASM в Chromium, security policy | Браузърна alpha, изисква реален Telegram тест |

Точният обхват и изискванията се съхраняват и в `shared/native_client_matrix.json`. **Нито един от тези клиенти не е потвърден с истински Telegram SMS/QR логин, докато не преминат контролираните дву-акаунтни E2E проверки.**

## Проверени изходни кодове и криптография

- TDLib: един и същ оригинален commit и Git tree от `mobile/native/tdlib.lock.json`.
- Android OpenSSL 3.5.5: официален commit `67b5686b4419b4cb8caa502711c41815f5279751`, Git tree `43c82785964c40d20182b4fe817d92cd9dcb5453`. Компилира се локално от официален код със съответния Android NDK.
- Windows vcpkg: commit `ba33ef1a2fb3c6519e819cd767bb8fd1677f1323`, Git tree `409f4f95075821767493dc85e745e50ecd9c65dc`, `x64-windows-static`. Криптографията и zlib се свързват статично, за да няма частни Homebrew/vcpkg runtime пътища.
- Linux използва системните OpenSSL/zlib/SQLite библиотеки с динамично свързване; това не е самодостатъчно portable bundle.
- Apple използва отделния upstream Apple build и остава със **стар OpenSSL 3.1.5** в историческия iOS пример. Той трябва да бъде заменен/одитиран преди продукционна употреба. Непроверени зависимости не бива да се скриват.

Тези pin-ове доказват идентичност на Git изходния код, но **не доказват независим security audit** на всички компилатори, библиотеки или готови бинарни файлове. Временният Android allowlist се генерира от този CI build за целите на интегритета и **не е външно подписана независима одобрена allowlist**. Продукционният release gate остава затворен.

## Как да стартираш

От [GitHub Actions](https://github.com/biramentv-ux/dyrakDGram/actions) пусни тези три native workflow-а от точния `main` commit:

1. **Official native TDLib Windows and Android builds (developer only)**: Windows DLL+NSIS и трите Android ABI, debug APK, Android Emulator.
2. **Pinned official TDLib Linux native ABI + executable preview**: Linux ELF library и x64 архив с изпълнимия Tauri core.
3. **Official pinned TDLib Apple ABI and native developer previews**: macOS native app + iPhone/Simulator XCFramework, истински iOS Simulator FFI.

**Telegram Browser TDWeb checks** проверява браузърния шестия клиент; публикуването в GitHub Pages/GHCR използва съществуващите си отделни защитни проверки.

GitHub Actions трябва да завърши успешно на **точния commit SHA**, преди да се твърди, че са произведени и изпитани нативните binaries. Зелен Dart/Rust mock test сам по себе си не е доказателство за Telegram login.

## Допълнителен продукционен security gate

Добавени са реална проверка на външните подписи за macOS (Developer ID,
notarization, stapling) и Linux (отделен GPG подпис с фиксиран публичен ключ).
Съществуващите Windows, Android и iOS механизми проверяват съответните OS подписи.
Отделният одит за всички **шест** клиента изисква подписан от доверен независим
проверяващ отчет със SHA256 и точния Git SHA. Регистърът
`qa/evidence/dependency_reviews.json` е празен и **не удостоверява одит**.
Виж [Процедура за продукционен релийз](PRODUCTION_RELEASE_VERIFICATION.md).

## Оставащи задължителни условия за готов release

Довършване на независим dependency audit и SBOM; актуализация на Apple OpenSSL; проверка на NSIS/MSIX/Android AAB/IPA/DMG и предоставените лицензи; валидни подписи и сертификати; real-hardware QA (iPhone, Android, Windows, macOS, Linux), два доброволни реални Telegram тестови акаунта, SMS/QR/2FA/възстановяване, изпращане/получаване, offline/reconnect, защита на ключове, логове и архиви. Готовият web клиент изисква HTTPS и privacy/cross-origin одит.

Свързана документация: [официален native TDLib integration](NATIVE_TDLIB_INTEGRATION.md), [Apple native](APPLE_NATIVE_TDLIB.md), [Android](MOBILE_NATIVE_PROVENANCE.md) и [release QA](DEVICE_QA_RELEASE_GATE.md).
