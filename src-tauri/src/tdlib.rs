//! TDLib's official JSON C API, dynamically loaded at runtime.
//! The native client is owned by one thread. All requests and updates cross a
//! channel, so C pointers never escape that thread or cross an FFI lifetime.
//! This module contains the only unsafe code in the new client foundation.

use libloading::Library;
use serde_json::{json, Value};
use std::ffi::{c_char, c_void, CStr, CString};
use std::path::PathBuf;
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

fn open_library() -> Result<Library, String> {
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
    let library = open_library()?;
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
            | "getChats"
            | "loadChats"
            | "getChat"
            | "getChatHistory"
            | "sendMessage"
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
    state.send(request)
}

#[tauri::command]
pub fn telegram_configure(
    state: State<'_, TelegramBridge>,
    api_id: i32,
    api_hash: String,
) -> Result<(), String> {
    if api_id <= 0 || api_hash.len() != 32 || !api_hash.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Use your own valid Telegram API ID and 32-character API hash from my.telegram.org".into());
    }
    let database = state.app_data.join("tdlib");
    let files = state.app_data.join("files");
    std::fs::create_dir_all(&database).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&files).map_err(|e| e.to_string())?;
    state.send(json!({
        "@type": "setTdlibParameters",
        "use_test_dc": false,
        "database_directory": database.to_string_lossy(),
        "files_directory": files.to_string_lossy(),
        "use_file_database": true,
        "use_chat_info_database": true,
        "use_message_database": true,
        "use_secret_chats": false,
        "api_id": api_id,
        "api_hash": api_hash,
        "system_language_code": "bg",
        "device_model": "dyrakDGram Desktop",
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
