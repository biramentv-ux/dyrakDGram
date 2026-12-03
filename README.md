# dyrakDGram

Независим Telegram клиент (алфа). Не е официално приложение на Telegram и **не отключва Premium, Stars или платено съдържание**.

Десктоп входната точка е [`src-tauri/src/main.rs`](src-tauri/src/main.rs). Този файл описва само това, което тя реално регистрира. Версия на крейта: `0.5.0-alpha.2`. Реалният вход с акаунт, подписани инсталатори и security review **не са минати**. Ползвай тестов акаунт.

[Уеб алфа](https://dyrakdgram-web-alpha.vercel.app/) · [Ghost Mode](docs/GHOST_MODE.md) · [Браузър](docs/BROWSER_APP.md) · [TDLib](docs/NATIVE_TDLIB.md) · [Сигурност](docs/SECURITY_MODEL.md) · [Пътна карта](docs/ROADMAP.md)

## Какво пуска десктопът

`main.rs` вдига Tauri v1 прозорец и регистрира само тези команди:

| Модул | Команди |
|---|---|
| `tdlib` | `telegram_status`, `telegram_configure`, `telegram_send`, `telegram_pick_document`, `telegram_pick_attachment` |
| `profiles` | `telegram_profile_list`, `telegram_profile_create`, `telegram_profile_select` |
| `template_extensions` | списък, импорт и включване на data-only шаблони |
| `foreign_plugin_inspector` | преглед и карантина на чужди пакети, **без изпълнение** |
| `python_plugins` | импорт и пускане само след изричен grant |

Няма `init_plugins()`. Няма payment, Stars или Premium команди.

В сорса още има: основни и архивни списъци, папки от `getChatFolders`, закачане, едногодишно заглушаване, непрочетено, местене между основни и архив, публично отваряне по username, теми във форум-група, „пише…“ (спира се от Ghost Mode), чернова само към същия акаунт, отметки за прочитане на изходящи, вход и изход от група, запазени съобщения (`createPrivateChat` с `force: false`), миниатюра от TDLib и известие в браузъра само докато разделът е скрит (без текст на съобщението). Също текстови съобщения през официалния TDLib JSON мост, локален ключ за базата (Argon2, passphrase не се записва), до 16 отделни профила (един активен, смяната рестартира процеса), BG/EN/RU низове, браузърен TDWeb пакет и Flutter мобилна обвивка. Мобилните алфа пакети **нямат** native TDLib и не са работещ Telegram. Обаждания, стикер панел, запис на гласови бележки и няколко едновременни акаунта още не са готови. Подробностите са в `docs/ROADMAP.md`.

## Какво няма

Премахнати са стабовете и текстовете, които обещаваха байпас:

- `MK_FuckPayments`, `FakePaymentInterceptor`, `UnlockStarsContent`, `LocalTelegramPremium`, fake Stars генератори
- root C++/CMake „плъгини“, които само печатаха в конзолата
- `npm-cache/`, `unsloth-tmp/`, `.unsloth_attachments/`
- дублиращите README файлове, които противоречаха на `main.rs`

Тези неща никога не са сменяли сървърния абонамент на Telegram. Локален флаг `setPremium(true)` не е Premium. Историческият списък от 105 имена остава само като архив в [`shared/plugins/legacy_catalog.json`](shared/plugins/legacy_catalog.json) със статус blocked / not integrated.

Ghost Mode спира `viewMessages` и typing **от този клиент**. Не прави акаунта невидим.

## Стартиране

1. Rust stable и зависимостите на Tauri v1. На Windows: WebView2.
2. Официален TDLib (`tdjson`). Път в `DYRAKDGRAM_TDLIB_LIBRARY` или под `src-tauri/resources/tdlib`. Бинарките не са в това репо.
3. Собствени `api_id` и `api_hash` от [my.telegram.org](https://my.telegram.org). Не ги комитвай.
4. От корена: `cargo run -p dyrak-dgram`
5. В приложението: API данните, passphrase поне 12 знака, после официалният вход на Telegram.

Без passphrase локалната база не се декриптира. Приложението не пази passphrase-а и API hash-а.

Проверки, които не доказват мрежов вход: `cargo check --workspace`, `cargo test --workspace`, `node --test web/app/app.test.mjs`.

## Лиценз

MIT за кода в репото. Native библиотеките си остават с техните лицензи.
