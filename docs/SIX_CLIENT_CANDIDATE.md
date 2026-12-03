# Единен проверен dyrakDGram пакет: шест клиента

**Текущ статус: автоматизиран, строго проверяван и НЕПОДПИСАН developer candidate, не production release.**

След компилацията на същия точен Git commit в четирите независими CI системи, новият [Six-client exact-SHA native developer candidate](https://github.com/biramentv-ux/dyrakDGram/actions/workflows/six-client-candidate.yml) workflow събира **един ZIP за преглед** със следните реални бинарни кандидати:

| Поддиректория | Какво съдържа | Източник |
| --- | --- | --- |
| `windows/` | Неподписан NSIS setup за Windows x64, с изградената TDLib DLL | Native Windows and Android CI |
| `linux/` | Linux x64 native TDLib + изпълним Tauri preview | Native Linux CI |
| `macos/` | macOS Tauri `.app` в ZIP с source-built TDLib | Native Apple CI |
| `android/` | Debug APK с TDLib за 3 ABI и изпробван емулатор | Native Windows and Android CI |
| `ios/` | Отделни неподписани iPhone/Simulator `.app` ZIP и истински TDLib XCFramework | Native Apple CI |
| `web/` | Self-hosted TDWeb/Worker/WASM клиент от същия commit, проверен с Chromium | Browser CI + candidate rebuild |

`scripts/six_client_candidate.py` отказва липсващ клиент, празна папка, неподходящ файл, симлинк или различен SHA и генерира `CANDIDATE_MANIFEST.json` и `SHA256SUMS`. Всяка нативна CI система проверява **произхода и изпълнението** на собствените си бинарни файлове, не само наличие на имена. Дори при зелени тестове манифестът остава `production_release_approved=false`, `signed_release=false` и `physical_device_qa_verified=false`.

## Условия за сборния пакет

1. Всички 4 основни CI проверки (Desktop, Mobile, Browser, CodeQL) трябва да имат `completed/success` за точно текущия `main` commit. За това отново се изпълнява `scripts/release_gate.mjs`.
2. **Четири други workflow-а** трябва независимо да са зелени за същия `main` SHA с GitHub събитие `push`: Windows+Android native, Linux native, Apple native и TDWeb Browser. Изключени са PR и предишни SHA резултати.
3. Всички 5 native бинарни артефакта се изтеглят по **конкретните CI run ID**, без прехвърляне на непроверени публични бинарни издания.
4. TDWeb се изгражда отново от същия commit, а истинският Chromium тест за worker/WebAssembly се повтаря.
5. Накрая се създава един ZIP с отделни подпакети за всяка платформа, контролни суми и ясен предупредителен файл. Архивът е достъпен само в GitHub Actions artifacts с ограничено съхранение, **не** в GitHub Releases.

Workflow-ът се активира при успешен завършек на посочените native/browser CI проверки на `main`, или ръчно чрез `workflow_dispatch`. Ако липсва дори една необходима проверка или архив, **кандидатът няма да се публикува**. Същото важи, ако `main` се промени преди финалната проверка.

## GitHub prerelease за шестте клиента

След независим успешен `six-client-candidate.yml` за **същия точен main
SHA**, новият `.github/workflows/publish-six-client-alpha2.yml` проверява
отново четирите source CI процеса, четирите native/browser workflow-а,
отделния RustSec/npm scan, SHA256 на общия ZIP и всички файлове вътре.

**Само тогава** създава НОВ, неизменяем `v0.5.0-alpha.2` GitHub
**prerelease** с шест отделни платформени кандидата, общ архив, манифест
и `SHA256SUMS`. Съществуващият `v0.5.0-alpha.1` се запазва.
Нито сертификати, нито нотаризация, нито реален Telegram вход се
измислят или обозначават като преминали. При неуспех workflow-ът
**не публикува** нов release. Виж [бележките за alpha.2](RELEASE_050_ALPHA2.md).

## Какво остава за официален signed production release

- Съвременна, сигурна и независимо одитирана версия на OpenSSL за iOS; проверени всички транзитивни зависимости/SBOM.
- Издателски сертификат за Windows, Apple Developer Team + provisioning и notarization, независим Android signing key. Валидиране на реалните подписи със системните инструменти и release-артефактите.
- Тестове за SMS/QR/2FA и изпращане/получаване между **два контролирани Telegram акаунта**; преглед на реални телефони/компютри, рестарт на сесията, криптирано локално съхранение и защита на ключове.
- Строгият `scripts/release_gate.mjs --release` продължава **да отказва** без подписани доказателства за реални устройства и пълните изисквания на проекта (105/105 исторически плъгина и съответния mobile feature scope).

**Важно:** Нито GitHub CI, нито ChatGPT имат право да издават Apple/Windows сертификати вместо собственика или да въвеждат лични Telegram OTP кодове. Не качвайте пароли, API Hash, SMS кодове и частни ключове в GitHub или в чата.

## Стартиране

[Workflow: Six-client exact-SHA native developer candidate](https://github.com/biramentv-ux/dyrakDGram/actions/workflows/six-client-candidate.yml)

За статус на изпитването по всяка ОС използвайте [GitHub Actions](https://github.com/biramentv-ux/dyrakDGram/actions). За предишния, вече публикуван `v0.5.0-alpha.1` важат старите обозначения `NO-TDLIB` / `requires-TDLib`; новата сборна проверка **не** променя този immutable prerelease и не го обозначава погрешно като работещ native bundle.

## Feature and plugin inventory

`CANDIDATE_MANIFEST.json` includes the source-declared status of every row in
the community feature matrix and the historical plugin catalogue, including
aliases, incomplete features and blocked claims. These rows document coverage;
they are not plugin binaries, new functionality or installation evidence.
An inventory never changes the exact-commit build requirements, approval flags,
signing requirements, privacy boundaries or device verification.
