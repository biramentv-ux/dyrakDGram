//! dyrakDGram desktop entry point.
//! Only verified TDLib messaging commands are exposed to the UI.
//! Legacy payment/Premium demo plugins are intentionally NOT registered.

mod tdlib;

use tauri::Manager;

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let app_data = app.path_resolver().app_data_dir().ok_or_else(|| {
                std::io::Error::new(
                    std::io::ErrorKind::NotFound,
                    "Unable to determine application data directory",
                )
            })?;
            std::fs::create_dir_all(&app_data)?;
            let bridge = tdlib::TelegramBridge::start(app.handle(), app_data)?;
            app.manage(bridge);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            tdlib::telegram_status,
            tdlib::telegram_configure,
            tdlib::telegram_send,
            tdlib::telegram_pick_document,
            tdlib::telegram_pick_attachment,
        ])
        .run(tauri::generate_context!())
        .expect("Unable to start dyrakDGram desktop window");
}
