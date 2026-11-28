//! TDLib's official JSON C API, dynamically loaded at runtime.
//! The native client is owned by one thread. All requests and updates cross a
//! channel, so C pointers never escape that thread or cross an FFI lifetime.
//! This module contains the only unsafe code in the new client foundation.

use argon2::Argon2;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use libloading::Library;
use rand_core::{OsRng, RngCore};
use serde_json::{json, Value};
use std::ffi::{c_char, c_void, CStr, CString};
use std::fs::OpenOptions;
use std::io::Write;
use std::path::{Path, PathBuf};
#[cfg(unix)]
use std::os::unix::fs::OpenOptionsExt;
use zeroize::Zeroize;
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use tauri::{AppHandle, Manager, State};

type ClientCreate = unsafe extern "C" fn() -> *mut c_void;
type ClientSend = unsafe extern "C" fn(*mut c_void, *const c_char);
type ClientReceive = unsafe extern "C" fn(*mut c_void, f64) -> *const c_char;
type ClientDestroy = unsafe extern "C" fn(*mut c_void);

pub struct TelegramBridge {
    sender: mpsc::Sender<Value>,
    status: Arc<Mutex<String>>,
    app_data: PathBuf,
}

impl TelegramBridge {
    pub fn start(app: AppHandle, app_data: PathBuf) -> Result<Self, String> {
        let (sender, receiver) = mpsc::channel();
        let status = Arc::new(Mutex::new("starting".to_owned()));
        let worker_status = Arc::clone(&status);
        thread::Builder::new()
            .name("telegram-tdlib".to_string())
            .spawn(move || worker(app, receiver, worker_status))
            .map_err(|e| format!("Unable to start Telegram worker: {e}"))?;
        Ok(Self {
            sender,
            status,
            app_data,
        })
    }

    fn send(&self, request: Value) -> Result<(), String> {
        self.sender
            .send(request)
            .map_err(|_| "Telegram worker has stopped".to_owned())
    }
}

fn report(app: &AppHandle, status: &Arc<Mutex<String>>, message: String) {
    if let Ok(mut current) = status.lock() {
        *current = message.clone();
    }
    let _ = app.emit_all("telegram:status", message);
}

fn open_library(app: &AppHandle) -> Result<Library, String> {
    if let Ok(path) = std::env::var("DYRAKDGRAM_TDLIB_LIBRARY") {
        // SAFETY: the library is kept alive until after all function pointers are
        // finished being used, inside the worker thread.
        return unsafe { Library::new(path) }.map_err(|e| format!("Cannot load TDLib: {e}"));
    }
    #[cfg(target_os = "windows")]
    let names = &["tdjson.dll"][..];
    #[cfg(target_os = "macos")]
    let names = &["libtdjson.dylib"][..];
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    let names = &["libtdjson.so"][..];

    // First look in the application's native resources, so a signed installer
    // can bundle TDLib without requiring a machine-wide installation.
    for name in names {
        // This path matches the relative path registered in tauri.conf.json.
        // It resolves to the correct resources directory after packaging.
        let relative = PathBuf::from("resources").join("tdlib").join(name);
        let candidate = app.path_resolver().resolve_resource(&relative);
        if let Some(candidate) = candidate {
            if candidate.is_file() {
                // SAFETY: native library lifetime is bounded by the worker.
                if let Ok(lib) = unsafe { Library::new(&candidate) } {
                    return Ok(lib);
                }
            }
        }
        // Cargo debug runs are not necessarily using bundled resource paths.
        let dev_path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(&relative);
        if dev_path.is_file() {
            // SAFETY: native library lifetime is bounded by the worker.
            if let Ok(lib) = unsafe { Library::new(&dev_path) } {
                return Ok(lib);
            }
        }
    }
    for name in names {
        // SAFETY: same as above. No code is called until the required symbols
        // have been checked.
        if let Ok(lib) = unsafe { Library::new(name) } {
            return Ok(lib);
        }
    }
    Err(format!(
        "TDLib native library not found ({}). Install official TDLib or set DYRAKDGRAM_TDLIB_LIBRARY to the full path.",
        names.join(", ")
    ))
}

fn worker(app: AppHandle, receiver: mpsc::Receiver<Value>, status: Arc<Mutex<String>>) {
    let result = run_worker(&app, receiver, &status);
    if let Err(error) = result {
        report(&app, &status, format!("error: {error}"));
    } else {
        report(&app, &status, "stopped".into());
    }
}

fn run_worker(
    app: &AppHandle,
    receiver: mpsc::Receiver<Value>,
    status: &Arc<Mutex<String>>,
) -> Result<(), String> {
    let library = open_library(app)?;
    // SAFETY: each symbol type matches the TDLib td_json_client.h ABI.
    // The library outlives all function pointers and their calls below.
    let (create, send, receive, destroy): (
        ClientCreate,
        ClientSend,
        ClientReceive,
        ClientDestroy,
    ) = unsafe {
        (
            *library.get(b"td_json_client_create\0").map_err(|e| e.to_string())?,
            *library.get(b"td_json_client_send\0").map_err(|e| e.to_string())?,
            *library.get(b"td_json_client_receive\0").map_err(|e| e.to_string())?,
            *library.get(b"td_json_client_destroy\0").map_err(|e| e.to_string())?,
        )
    };
    // SAFETY: the native client is created, used and destroyed on this thread.
    let client = unsafe { create() };
    if client.is_null() {
        return Err("TDLib failed to create a client".to_owned());
    }
    report(app, status, "ready".to_owned());

    let mut should_stop = false;
    while !should_stop {
        loop {
            match receiver.try_recv() {
                Ok(request) => {
                    let serialized = request.to_string();
                    let c_request = CString::new(serialized)
                        .map_err(|_| "Invalid JSON request".to_owned())?;
                    // SAFETY: client and string pointers are valid for the call.
                    unsafe { send(client, c_request.as_ptr()) };
                }
                Err(mpsc::TryRecvError::Empty) => break,
                Err(mpsc::TryRecvError::Disconnected) => {
                    should_stop = true;
                    break;
                }
            }
        }
        if should_stop {
            break;
        }

        // SAFETY: the returned memory is owned by TDLib. Copy it before the
        // next TDLib API call, since its lifetime ends on the next receive.
        let ptr = unsafe { receive(client, 0.1) };
        if !ptr.is_null() {
            let raw = unsafe { CStr::from_ptr(ptr) }.to_string_lossy().into_owned();
            if let Ok(event) = serde_json::from_str::<Value>(&raw) {
                let _ = app.emit_all("telegram:event", event);
            }
        }
    }
    // SAFETY: stop using the client after destruction.
    unsafe { destroy(client) };
    Ok(())
}

fn allowed_request(method: &str) -> bool {
    matches!(
        method,
        "getAuthorizationState"
            | "setAuthenticationPhoneNumber"
            | "checkAuthenticationCode"
            | "checkAuthenticationPassword"
            | "setAuthenticationEmailAddress"
            | "checkAuthenticationEmailCode"
            | "registerUser"
            | "requestQrCodeAuthentication"
            | "getChats"
            | "loadChats"
            | "getChat"
            | "getChatHistory"
            | "sendMessage"
            | "editMessageText"
            | "deleteMessages"
            | "searchChatMessages"
            | "getMessageProperties"
            | "viewMessages"
            | "downloadFile"
            | "getMe"
            | "logOut"
    )
}

#[tauri::command]
pub fn telegram_status(state: State<'_, TelegramBridge>) -> String {
    state
        .status
        .lock()
        .map(|value| value.clone())
        .unwrap_or_else(|_| "error: TDLib state lock failed".to_owned())
}

#[tauri::command]
pub fn telegram_send(state: State<'_, TelegramBridge>, request: Value) -> Result<(), String> {
    let method = request
        .get("@type")
        .and_then(Value::as_str)
        .ok_or("Missing Telegram request type")?;
    if !allowed_request(method) {
        return Err(format!("Unsupported Telegram request: {method}"));
    }
    // Prevent unlimited requests, extremely large messages and intentionally
    // malformed payloads crossing the JSON/C boundary.
    if request.to_string().len() > 128 * 1024 {
        return Err("Telegram request is too large".to_owned());
    }
    match method {
        "getChats" | "loadChats" | "getChatHistory" => {
            let limit = request.get("limit").and_then(Value::as_i64).unwrap_or(0);
            if !(1..=100).contains(&limit) {
                return Err("Telegram list limit must be between 1 and 100".into());
            }
        }
        "sendMessage" => {
            let text = request.pointer("/input_message_content/text/text")
                .and_then(Value::as_str).unwrap_or("");
            if text.trim().is_empty() || text.chars().count() > 4096 {
                return Err("A text message must contain 1 to 4096 characters".into());
            }
            if request.pointer("/input_message_content/@type").and_then(Value::as_str) != Some("inputMessageText") {
                return Err("Only text messages are enabled in this release".into());
            }
        }
        "editMessageText" => {
            let text = request.pointer("/input_message_content/text/text")
                .and_then(Value::as_str).unwrap_or("");
            let type_name = request.pointer("/input_message_content/@type")
                .and_then(Value::as_str).unwrap_or("");
            if type_name != "inputMessageText" || text.trim().is_empty() || text.chars().count() > 4096 {
                return Err("Message edits must contain 1 to 4096 text characters".into());
            }
            if request.get("chat_id").and_then(Value::as_i64).unwrap_or(0) == 0
                || request.get("message_id").and_then(Value::as_i64).unwrap_or(0) == 0 {
                return Err("Missing chat or message identifier".into());
            }
        }
        "deleteMessages" => {
            let ids = request.get("message_ids").and_then(Value::as_array)
                .ok_or("Message identifiers are required")?;
            if ids.is_empty() || ids.len() > 100 || ids.iter().any(|id| id.as_i64().unwrap_or(0) == 0) {
                return Err("Delete request must have 1 to 100 message IDs".into());
            }
            if request.get("chat_id").and_then(Value::as_i64).unwrap_or(0) == 0
                || request.get("revoke").and_then(Value::as_bool).is_none() {
                return Err("Delete request requires chat ID and revoke flag".into());
            }
        }
        "searchChatMessages" => {
            let query = request.get("query").and_then(Value::as_str).unwrap_or("");
            let limit = request.get("limit").and_then(Value::as_i64).unwrap_or(0);
            if request.get("chat_id").and_then(Value::as_i64).unwrap_or(0) == 0
                || query.trim().is_empty() || query.chars().count() > 200
                || !(1..=100).contains(&limit) {
                return Err("Search requires chat ID, 1-200 character query and limit 1-100".into());
            }
        }
        "getMessageProperties" => {
            if request.get("chat_id").and_then(Value::as_i64).unwrap_or(0) == 0
                || request.get("message_id").and_then(Value::as_i64).unwrap_or(0) == 0 {
                return Err("Missing chat or message identifier".into());
            }
        }
        "viewMessages" => {
            let size = request.get("message_ids").and_then(Value::as_array).map_or(0, Vec::len);
            if size == 0 || size > 100 { return Err("Invalid message view batch".into()); }
        }
        "downloadFile" => {
            let priority = request.get("priority").and_then(Value::as_i64).unwrap_or(0);
            if !(1..=32).contains(&priority) { return Err("Invalid download priority".into()); }
        }
        _ => {}
    }
    state.send(request)
}


/// Files can be sent only after selection in an OS-owned file dialog. The
/// renderer never supplies an arbitrary local path to Telegram.
#[tauri::command]
pub fn telegram_pick_document(app: AppHandle, chat_id: i64) -> Result<(), String> {
    if chat_id == 0 {
        return Err("Select a Telegram conversation first".into());
    }
    let handle = app.clone();
    tauri::api::dialog::FileDialogBuilder::new()
        .set_title("Избери файл за изпращане в Telegram")
        .pick_file(move |selected_path| {
            if let Some(path) = selected_path {
                if !path.is_file() {
                    let _ = handle.emit_all("telegram:file-error", "Selected file is unavailable");
                    return;
                }
                let request = json!({
                    "@type": "sendMessage",
                    "@extra": "send-document",
                    "chat_id": chat_id,
                    "input_message_content": {
                        "@type": "inputMessageDocument",
                        "document": {
                            "@type": "inputFileLocal",
                            "path": path.to_string_lossy()
                        },
                        "disable_content_type_detection": true,
                        "caption": {
                            "@type": "formattedText",
                            "text": "",
                            "entities": []
                        }
                    }
                });
                if let Err(error) = handle.state::<TelegramBridge>().send(request) {
                    let _ = handle.emit_all("telegram:file-error", error);
                }
            }
        });
    Ok(())
}

/// Create a per-installation random salt and derive a 256-bit database key.
/// The password itself and derived key are never written to disk by this app.
/// Without the original password the TDLib database cannot be recovered.
fn tdlib_profile_directory(app_data: &Path, use_test_dc: bool) -> PathBuf {
    // Preserve the existing production profile layout. Test credentials and
    // session DB are always isolated under an independent root and salt.
    if use_test_dc {
        app_data.join("telegram-test-dc")
    } else {
        app_data.to_path_buf()
    }
}

fn derive_database_key(app_data: &Path, passphrase: &str) -> Result<String, String> {
    let salt_path = app_data.join("database.salt");
    let salt = match std::fs::read(&salt_path) {
        Ok(salt) => salt,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
            let mut salt = [0u8; 16];
            OsRng.fill_bytes(&mut salt);
            let mut options = OpenOptions::new();
            options.write(true).create_new(true);
            #[cfg(unix)]
            options.mode(0o600);
            let mut file = options.open(&salt_path).map_err(|e| format!("Cannot create database salt: {e}"))?;
            file.write_all(&salt).map_err(|e| format!("Cannot save database salt: {e}"))?;
            salt.to_vec()
        }
        Err(err) => return Err(format!("Cannot read database salt: {err}")),
    };
    if salt.len() != 16 { return Err("Invalid TDLib database salt length".into()); }
    let mut key = [0u8; 32];
    Argon2::default()
        .hash_password_into(passphrase.as_bytes(), &salt, &mut key)
        .map_err(|e| format!("Database key derivation failed: {e}"))?;
    let encoded = BASE64.encode(key);
    key.zeroize();
    Ok(encoded)
}

#[tauri::command]
pub fn telegram_configure(
    state: State<'_, TelegramBridge>,
    api_id: i32,
    api_hash: String,
    database_passphrase: String,
    use_test_dc: bool,
) -> Result<(), String> {
    if api_id <= 0 || api_hash.len() != 32 || !api_hash.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Use your own valid Telegram API ID and 32-character API hash from my.telegram.org".into());
    }
    if database_passphrase.chars().count() < 12 {
        return Err("Database passphrase must contain at least 12 characters".into());
    }
    let profile = tdlib_profile_directory(&state.app_data, use_test_dc);
    std::fs::create_dir_all(&profile).map_err(|e| e.to_string())?;
    let mut database_passphrase = database_passphrase;
    let database_key_result = derive_database_key(&profile, &database_passphrase);
    database_passphrase.zeroize();
    let database_key = database_key_result?;
    let database = profile.join("tdlib");
    let files = profile.join("files");
    std::fs::create_dir_all(&database).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&files).map_err(|e| e.to_string())?;
    state.send(json!({
        "@type": "setTdlibParameters",
        "use_test_dc": use_test_dc,
        "database_directory": database.to_string_lossy(),
        "files_directory": files.to_string_lossy(),
        "database_encryption_key": database_key,
        "use_file_database": true,
        "use_chat_info_database": true,
        "use_message_database": true,
        "use_secret_chats": false,
        "api_id": api_id,
        "api_hash": api_hash,
        "system_language_code": "bg",
        "device_model": "dyrakDGram Desktop",
        "system_version": std::env::consts::OS,
        "application_version": env!("CARGO_PKG_VERSION")
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_explicit_tdlib_methods_are_accepted() {
        assert!(allowed_request("getChatHistory"));
        assert!(allowed_request("sendMessage"));
        assert!(allowed_request("viewMessages"));
        assert!(allowed_request("editMessageText"));
        assert!(allowed_request("deleteMessages"));
        assert!(allowed_request("searchChatMessages"));
        assert!(allowed_request("getMessageProperties"));
        assert!(allowed_request("downloadFile"));
        assert!(!allowed_request("setTdlibParameters"));
        assert!(!allowed_request("deleteAccount"));
        assert!(!allowed_request("unknown"));
    }

    #[test]
    fn tdlib_login_request_is_explicitly_whitelisted() {
        for method in [
            "getAuthorizationState",
            "setAuthenticationPhoneNumber",
            "checkAuthenticationCode",
            "checkAuthenticationPassword",
            "checkAuthenticationEmailCode",
            "logOut",
        ] {
            assert!(allowed_request(method), "missing authorization method: {method}");
        }
    }

    #[test]
    fn unsafe_tdlib_methods_are_never_exposed_through_ipc() {
        for method in ["deleteAccount", "setTdlibParameters", "readFile", "setLogVerbosityLevel"] {
            assert!(!allowed_request(method), "unexpectedly exposed: {method}");
        }
    }
}

#[cfg(test)]
mod crypto_tests {
    use super::*;
    #[test]
    fn key_derivation_is_stable_with_same_passphrase_and_salt() {
        let salt = [9u8; 16];
        let mut first = [0u8; 32];
        let mut second = [0u8; 32];
        Argon2::default().hash_password_into(b"a-long-passphrase-for-test", &salt, &mut first).unwrap();
        Argon2::default().hash_password_into(b"a-long-passphrase-for-test", &salt, &mut second).unwrap();
        assert_eq!(first, second);
        first.zeroize(); second.zeroize();
    }
}

#[cfg(test)]
mod profile_tests {
    use super::*;

    #[test]
    fn production_profile_remains_at_original_path() {
        let base = std::env::temp_dir().join("dyrakdgram-profile-test");
        assert_eq!(tdlib_profile_directory(&base, false), base);
    }

    #[test]
    fn testing_never_shares_production_database_or_salt() {
        let base = std::env::temp_dir().join("dyrakdgram-profile-test");
        let prod = tdlib_profile_directory(&base, false);
        let test = tdlib_profile_directory(&base, true);
        assert_ne!(prod.join("database.salt"), test.join("database.salt"));
        assert_ne!(prod.join("tdlib"), test.join("tdlib"));
        assert_eq!(test, base.join("telegram-test-dc"));
    }
}
