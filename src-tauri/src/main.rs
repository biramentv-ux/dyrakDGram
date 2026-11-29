//! dyrakDGram desktop entry point.
//! Only verified TDLib messaging commands are exposed to the UI.
//! Legacy payment/Premium demo plugins are intentionally NOT registered.

mod profiles;
mod tdlib;
mod template_extensions;
mod foreign_plugin_inspector;
mod python_plugins;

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
            let profiles = profiles::ProfileStore::new(app_data.clone())?;
            let launched_id = profiles.launched_id().to_owned();
            let bridge = tdlib::TelegramBridge::start(app.handle(), app_data, launched_id)?;
            app.manage(profiles);
            app.manage(bridge);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            tdlib::telegram_status,
            tdlib::telegram_configure,
            tdlib::telegram_send,
            tdlib::telegram_pick_document,
            tdlib::telegram_pick_attachment,
            profiles::telegram_profile_list,
            profiles::telegram_profile_create,
            profiles::telegram_profile_select,
            template_extensions::telegram_template_extensions,
            template_extensions::telegram_import_template_extension,
            template_extensions::telegram_set_template_extension_enabled,
            foreign_plugin_inspector::telegram_foreign_plugin_list,
            foreign_plugin_inspector::telegram_foreign_plugin_import,
            foreign_plugin_inspector::telegram_foreign_plugin_remove,
            python_plugins::telegram_python_plugin_list,
            python_plugins::telegram_python_plugin_import,
            python_plugins::telegram_python_plugin_grant,
            python_plugins::telegram_python_plugin_run,
            python_plugins::telegram_python_plugin_remove,
        ])
        .run(tauri::generate_context!())
        .expect("Unable to start dyrakDGram desktop window");
}
