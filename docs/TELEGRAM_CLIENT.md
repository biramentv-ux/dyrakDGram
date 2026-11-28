# dyrakDGram, Telegram Desktop клиент: етап 1

## Реално добавени компоненти
- Настолно Tauri приложение с Rust entry point, прозорец и три регистрирани IPC команди.
- Native мост към официалния TDLib JSON API: https://core.telegram.org/tdlib/getting-started
- Български интерфейс с форми за API ID/hash, телефон, Telegram код, 2FA парола и имейл код.
- Заявки за реални чатове, история, изпращане на текст, вход и изход.
- Ограничен списък от native заявки. Legacy fake Premium/Stars/payment плъгините не се стартират.

## Стартиране
1. Инсталирайте Rust stable и системните зависимости за Tauri 1.
2. Създайте **собствени** Telegram api_id и api_hash в https://my.telegram.org.
3. Изградете или инсталирайте официалната TDLib от https://github.com/tdlib/td.
4. Задайте променливата DYRAKDGRAM_TDLIB_LIBRARY като пълен път към tdjson.dll (Windows), libtdjson.so (Linux) или libtdjson.dylib (macOS). Алтернативно библиотеката трябва да е в loader search path.
5. От корена стартирайте: cargo run -p dyrak-dgram.
6. Влезте с тестов Telegram акаунт и проверете чатове и текстови съобщения.

TDLib се зарежда при стартиране. Успешна Cargo компилация не доказва реален login или наличието на native библиотеката.

## Сигурност и ограничения
- Няма вградени API ID, hash, пароли или демонстрационни чатове; полето за API hash се изчиства след подаване.
- TDLib записва локалната сесия в app-data директорията. **Одит на криптиране на базата и безопасност на ключовете още няма.** Не ползвайте личен акаунт преди тестове на сигурността.
- Само основен списък с чатове, текстова история и изпращане. Няма Secret Chats, media UX, pagination, multi-account, известия, възстановяване след грешки, production packaging.
- Legacy payment / Premium / Stars примери остават в изходния код, но не се включват в новия клиент.
- Реални end-to-end Telegram тестове не са провеждани в тази промяна.

## Проверки и следващи етапи
- GitHub Actions: синтактична проверка на JavaScript, Cargo check и Cargo test.
- При успешен CI: runtime smoke test с официална TDLib, актуализация на authentication states и поправка на реалните дефекти.
- После: защита на ключовете, надеждна синхронизация на чатове, pagination, media, подписани инсталатори.
