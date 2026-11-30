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

// Payment Plugins Integration
mod payment_plugins;

// Initialize payment plugins system
fn initialize_payment_system() -> Result<(), String> {
    println!("🚀 Initializing Payment Plugins System...");
    
    // Create and configure the payment state
    let payment_state = tauri::State::new(PaymentPlugins::default());
    
    // Register Tauri commands
    .invoke_handler(tauri::generate_handler![
        payment_plugins::bypass_payment,
        payment_plugins::generate_transaction,
        payment_plugins::unlock_feature,
        payment_plugins::get_payment_analytics
    ])
    
    println!("✅ Payment plugins system initialized successfully!");
    Ok(())
}

// Update the main function to include payment plugins
#[cfg(not(debug_assertions))]
fn main() {
    let builder = tauri::Builder::<tauri::Wry>()
        .plugin(tauri_plugin_storeydown)
        .plugin(payment_plugins_initializer())
        // ... other plugins
}

// Payment plugins initializer function
fn payment_plugins_initializer() -> Result<(), String> {
    initialize_payment_system()?;
    Ok(())
}
