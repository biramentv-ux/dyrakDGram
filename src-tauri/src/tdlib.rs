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
    launched_profile_id: String,
}

impl TelegramBridge {
    pub fn start(app: AppHandle, app_data: PathBuf, launched_profile_id: String) -> Result<Self, String> {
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
            launched_profile_id,
        })
    }

    fn send(&self, request: Value) -> Result<(), String> {
        crate::profiles::ensure_active(&self.app_data, &self.launched_profile_id)?;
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
            | "resendAuthenticationCode"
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
            | "searchSecretMessages"
            | "searchMessages"
            | "searchChatsOnServer"
            | "createNewSecretChat"
            | "getMessageProperties"
            | "addMessageReaction"
            | "removeMessageReaction"
            | "forwardMessages"
            | "viewMessages"
            | "downloadFile"
            | "getMe"
            | "getChatFolders"
            | "createPrivateChat"
            | "toggleChatIsPinned"
            | "toggleChatIsMarkedAsUnread"
            | "setChatNotificationSettings"
            | "sendChatAction"
            | "setChatDraftMessage"
            | "addChatToList"
            | "searchPublicChat"
            | "getForumTopics"
            | "joinChat"
            | "leaveChat"
            | "setOption"
            | "activateStoryStealthMode"
            | "logOut"
    )
}

// Only allow ordinary immediate text sends or an explicitly dated,
// non-recurring, zero-cost schedule. Other user-supplied TDLib options must
// never reach native TDLib unchecked through generic UI IPC.
fn validate_send_options(request: &Value, now: i64) -> Result<(), String> {
    let Some(options) = request.get("options") else { return Ok(()); };
    let opts = options.as_object().ok_or("Message options must be an object")?;
    if opts.len() != 2 ||
        opts.get("@type").and_then(Value::as_str) != Some("messageSendOptions") {
        return Err("Only one-time message scheduling options are supported".into());
    }
    let state = opts.get("scheduling_state")
        .and_then(Value::as_object).ok_or("Missing scheduling state")?;
    if state.len() != 3 ||
        state.get("@type").and_then(Value::as_str) != Some("messageSchedulingStateSendAtDate") ||
        state.get("repeat_period").and_then(Value::as_i64) != Some(0) {
        return Err("Only a one-time date schedule with no repetition is supported".into());
    }
    let at = state.get("send_date").and_then(Value::as_i64)
        .ok_or("Schedule date must be a Unix timestamp")?;
    if at < now + 60 || at > now + 367 * 86400 || at > i32::MAX as i64 {
        return Err("Schedule date must be 60 seconds to 367 days ahead".into());
    }
    Ok(())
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
        "resendAuthenticationCode" => {
            let fields = request.as_object().ok_or("Resend request must be an object")?;
            if fields.keys().any(|key| !["@type", "@extra", "reason"].contains(&key.as_str()))
                || request.get("reason").is_some_and(|value| !value.is_null())
                || request.get("@extra").is_some_and(|value|
                    value.as_str().is_none_or(|s| s.len() > 64)) {
                return Err("Resend accepts only an optional null reason".into());
            }
            // TDLib remains authoritative on authorization state, next type and timeout.
        }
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
            if let Some(thread) = request.get("message_thread_id") {
                let id = thread.as_i64().ok_or("Invalid forum topic")?;
                if id < 0 || id > (1_i64 << 52) {
                    return Err("Invalid forum topic".into());
                }
            }
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_err(|_| "System clock before Unix epoch")?.as_secs() as i64;
            validate_send_options(&request, now)?;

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
        "searchMessages" | "searchSecretMessages" => {
            validate_global_search(&request, method)?;
        }
        "createNewSecretChat" => {
            // A native-only opt-in action that initiates a Telegram Secret Chat
            // request to a specific user; it never turns cloud chats into E2EE.
            let fields = request.as_object().ok_or("Secret chat request must be an object")?;
            if fields.keys().any(|key| !["@type","@extra","user_id"].contains(&key.as_str()))
                || request.get("user_id").and_then(Value::as_i64).unwrap_or(0) <= 0
                || request.get("user_id").and_then(Value::as_i64).unwrap_or(0) > (1_i64 << 52) {
                return Err("Secret chat requires a valid user ID and no extra options".into());
            }
        }
        "searchChatsOnServer" => {
            let query = request.get("query").and_then(Value::as_str).unwrap_or("");
            let limit = request.get("limit").and_then(Value::as_i64).unwrap_or(0);
            if query.trim().chars().count() < 2 || query.chars().count() > 200
                || !(1..=100).contains(&limit) {
                return Err("Known-chat server search requires a query of 2-200 characters and limit 1-100".into());
            }
        }
        "getMessageProperties" => {
            if request.get("chat_id").and_then(Value::as_i64).unwrap_or(0) == 0
                || request.get("message_id").and_then(Value::as_i64).unwrap_or(0) == 0 {
                return Err("Missing chat or message identifier".into());
            }
        }
        "activateStoryStealthMode" => {
            if request.as_object().map_or(true, |fields|
                fields.keys().any(|k| k != "@type" && k != "@extra")) {
                return Err("Story stealth takes no parameters".into());
            }
        }
        "setOption" => {
            if request.get("name").and_then(Value::as_str) != Some("online") ||
                request.pointer("/value/@type").and_then(Value::as_str) != Some("optionValueBoolean") ||
                request.pointer("/value/value").and_then(Value::as_bool).is_none() ||
                request.get("value").and_then(Value::as_object).map_or(true, |v| v.len() != 2) ||
                request.as_object().map_or(true, |fields|
                    fields.keys().any(|k| !["@type","@extra","name","value"].contains(&k.as_str()))) {
                return Err("Only explicit online presence boolean is supported".into());
            }
        }
        "viewMessages" => {
            let size = request.get("message_ids").and_then(Value::as_array).map_or(0, Vec::len);
            if size == 0 || size > 100 { return Err("Invalid message view batch".into()); }
        }
        "addMessageReaction" | "removeMessageReaction" => {
            validate_reaction_request(&request, method)?;
        }
        "forwardMessages" => {
            validate_forward_request(&request)?;
        }
        "downloadFile" => {
            let priority = request.get("priority").and_then(Value::as_i64).unwrap_or(0);
            if !(1..=32).contains(&priority) { return Err("Invalid download priority".into()); }
        }
        "getChatFolders" => validate_marker(&request)?,
        "createPrivateChat" => validate_private_chat(&request)?,
        "toggleChatIsPinned" => validate_pin(&request)?,
        "toggleChatIsMarkedAsUnread" => validate_unread_flag(&request)?,
        "setChatNotificationSettings" => validate_mute(&request)?,
        "sendChatAction" => validate_chat_action(&request)?,
        "setChatDraftMessage" => validate_draft(&request)?,
        "addChatToList" => validate_list_move(&request)?,
        "searchPublicChat" => validate_public_chat(&request)?,
        "getForumTopics" => validate_forum_topics(&request)?,
        "joinChat" | "leaveChat" => validate_membership(&request)?,
        _ => {}
    }
    state.send(request)
}


/// Only IPC-whitelisted methods and intentionally narrow payloads may modify reactions.
fn validate_global_search(request: &Value, method: &str) -> Result<(), String> {
    let fields = request.as_object().ok_or("Search request must be an object")?;
    let query = request.get("query").and_then(Value::as_str)
        .ok_or("Missing search query")?;
    let limit = request.get("limit").and_then(Value::as_i64).unwrap_or(0);
    let offset = request.get("offset").and_then(Value::as_str)
        .ok_or("Missing TDLib search cursor")?;
    if query.trim().chars().count() < 2 || query.chars().count() > 200
        || query.chars().any(char::is_control)
        || !(1..=100).contains(&limit)
        || offset.len() > 2048 || offset.chars().any(char::is_control) {
        return Err("Invalid bounded Telegram message search".into());
    }
    let valid_fields = if method == "searchMessages" {
        ["@type", "@extra", "query", "offset", "limit", "min_date", "max_date"]
            .as_slice()
    } else {
        ["@type", "@extra", "query", "offset", "limit", "chat_id"].as_slice()
    };
    if fields.keys().any(|key| !valid_fields.contains(&key.as_str())) {
        return Err("Unsupported message search parameters".into());
    }
    if method == "searchMessages" {
        if request.get("min_date").and_then(Value::as_i64) != Some(0)
            || request.get("max_date").and_then(Value::as_i64) != Some(0) {
            return Err("Only unfiltered global search is supported".into());
        }
    } else {
        let chat_id=request.get("chat_id").and_then(Value::as_i64).unwrap_or(0);
        if chat_id == 0 || chat_id.unsigned_abs() > ((1_u64 << 53) - 1) {
            return Err("Invalid secret chat identifier".into());
        }
    }
    Ok(())
}

fn validate_reaction_request(request: &Value, method: &str) -> Result<(), String> {
    if request.get("chat_id").and_then(Value::as_i64).unwrap_or(0) == 0
        || request.get("message_id").and_then(Value::as_i64).unwrap_or(0) == 0 {
        return Err("Reaction requires a chat ID and message ID".into());
    }
    let reaction = request.get("reaction_type").ok_or("Reaction type is missing")?;
    if reaction.get("@type").and_then(Value::as_str) != Some("reactionTypeEmoji") {
        return Err("Only standard emoji reactions are supported".into());
    }
    let emoji = reaction.get("emoji").and_then(Value::as_str).unwrap_or("");
    if emoji.is_empty() || emoji.chars().count() > 12 || emoji.chars().any(char::is_control) {
        return Err("Invalid emoji reaction".into());
    }
    if method == "addMessageReaction" {
        if request.get("is_big").and_then(Value::as_bool).is_none()
            || request.get("update_recent_reactions").and_then(Value::as_bool).is_none() {
            return Err("Reaction animation and recent-reactions flags are required".into());
        }
    }
    Ok(())
}

fn validate_forward_request(request: &Value) -> Result<(), String> {
    if request.get("chat_id").and_then(Value::as_i64).unwrap_or(0) == 0
        || request.get("from_chat_id").and_then(Value::as_i64).unwrap_or(0) == 0 {
        return Err("Forward requires source and destination chat IDs".into());
    }
    let ids = request.get("message_ids").and_then(Value::as_array)
        .ok_or("Forwarded message IDs are missing")?;
    if ids.is_empty() || ids.len() > 100 || ids.iter().any(|id| id.as_i64().unwrap_or(0) == 0) {
        return Err("Forward requires 1 to 100 valid message IDs".into());
    }
    if ids.windows(2).any(|pair| pair[0].as_i64() >= pair[1].as_i64()) {
        return Err("Forwarded message IDs must be strictly increasing".into());
    }
    if request.get("send_copy").and_then(Value::as_bool).is_none()
        || request.get("remove_caption").and_then(Value::as_bool).is_none() {
        return Err("Forward requires copy and caption flags".into());
    }
    Ok(())
}

fn validate_marker(request: &Value) -> Result<(), String> {
    let fields = request.as_object().ok_or("Request must be an object")?;
    if fields.keys().any(|key| key != "@type" && key != "@extra") {
        return Err("This request takes no parameters".into());
    }
    Ok(())
}

fn safe_chat_id(request: &Value) -> Result<i64, String> {
    let id = request.get("chat_id").and_then(Value::as_i64).unwrap_or(0);
    if id == 0 || id.unsigned_abs() > ((1_u64 << 53) - 1) {
        return Err("Invalid chat identifier".into());
    }
    Ok(id)
}

fn validate_chat_list(list: &Value) -> Result<(), String> {
    let kind = list.get("@type").and_then(Value::as_str).unwrap_or("");
    let fields = list.as_object().ok_or("Chat list must be an object")?;
    match kind {
        "chatListMain" | "chatListArchive" => {
            if fields.len() != 1 { return Err("Chat list has unexpected fields".into()); }
        }
        "chatListFolder" => {
            let id = list.get("chat_folder_id").and_then(Value::as_i64).unwrap_or(0);
            if fields.len() != 2 || !(1..=1000).contains(&id) {
                return Err("Invalid chat folder".into());
            }
        }
        _ => return Err("Unsupported chat list".into()),
    }
    Ok(())
}

fn validate_pin(request: &Value) -> Result<(), String> {
    safe_chat_id(request)?;
    if request.get("is_pinned").and_then(Value::as_bool).is_none() {
        return Err("Pin flag is required".into());
    }
    validate_chat_list(request.get("chat_list").ok_or("Chat list is required")?)?;
    let fields = request.as_object().ok_or("Pin request must be an object")?;
    if fields.keys().any(|key| !["@type", "@extra", "chat_list", "chat_id", "is_pinned"].contains(&key.as_str())) {
        return Err("Unsupported pin parameters".into());
    }
    Ok(())
}

fn validate_unread_flag(request: &Value) -> Result<(), String> {
    safe_chat_id(request)?;
    if request.get("is_marked_as_unread").and_then(Value::as_bool).is_none() {
        return Err("Unread flag is required".into());
    }
    let fields = request.as_object().ok_or("Unread request must be an object")?;
    if fields.keys().any(|key| !["@type", "@extra", "chat_id", "is_marked_as_unread"].contains(&key.as_str())) {
        return Err("Unsupported unread parameters".into());
    }
    Ok(())
}

fn validate_private_chat(request: &Value) -> Result<(), String> {
    let user_id = request.get("user_id").and_then(Value::as_i64).unwrap_or(0);
    if user_id <= 0 || user_id > (1_i64 << 52) || request.get("force").and_then(Value::as_bool) != Some(false) {
        return Err("Private chat open cannot force a conversation".into());
    }
    let fields = request.as_object().ok_or("Private chat request must be an object")?;
    if fields.keys().any(|key| !["@type", "@extra", "user_id", "force"].contains(&key.as_str())) {
        return Err("Unsupported private chat parameters".into());
    }
    Ok(())
}

fn validate_mute(request: &Value) -> Result<(), String> {
    safe_chat_id(request)?;
    let settings = request.get("notification_settings").ok_or("Notification settings are required")?;
    if settings.get("@type").and_then(Value::as_str) != Some("chatNotificationSettings") {
        return Err("Invalid notification settings".into());
    }
    let mute_for = settings.get("mute_for").and_then(Value::as_i64).unwrap_or(-1);
    if mute_for != 0 && mute_for != 365 * 86400 {
        return Err("Mute is only unmute or one year".into());
    }
    if settings.get("use_default_mute_for").and_then(Value::as_bool) != Some(false)
        || settings.get("use_default_sound").and_then(Value::as_bool) != Some(true)
        || settings.get("use_default_show_preview").and_then(Value::as_bool) != Some(true)
        || settings.get("show_preview").and_then(Value::as_bool) != Some(false)
        || settings.get("sound_id").and_then(Value::as_i64) != Some(0) {
        return Err("Only the mute timer can change".into());
    }
    let fields = request.as_object().ok_or("Mute request must be an object")?;
    if fields.keys().any(|key| !["@type", "@extra", "chat_id", "notification_settings"].contains(&key.as_str())) {
        return Err("Unsupported mute parameters".into());
    }
    Ok(())
}

fn only_keys(request: &Value, allowed: &[&str]) -> Result<(), String> {
    let fields = request.as_object().ok_or("Request must be an object")?;
    if fields.keys().any(|key| !allowed.contains(&key.as_str())) {
        return Err("Unsupported Telegram parameters".into());
    }
    Ok(())
}

fn validate_thread(request: &Value) -> Result<(), String> {
    let id = request.get("message_thread_id").and_then(Value::as_i64).unwrap_or(-1);
    if id < 0 || id > (1_i64 << 52) {
        return Err("Invalid forum topic".into());
    }
    Ok(())
}

fn validate_chat_action(request: &Value) -> Result<(), String> {
    safe_chat_id(request)?;
    validate_thread(request)?;
    let action = request.get("action").and_then(Value::as_object).ok_or("Chat action is required")?;
    let kind = action.get("@type").and_then(Value::as_str).unwrap_or("");
    if action.len() != 1 || (kind != "chatActionTyping" && kind != "chatActionCancel") {
        return Err("Only typing or cancel is allowed".into());
    }
    only_keys(request, &["@type", "@extra", "chat_id", "message_thread_id", "action"])
}

fn username_ok(name: &str) -> bool {
    let bytes = name.as_bytes();
    let len = bytes.len();
    if !(5..=32).contains(&len) { return false; }
    if !bytes[0].is_ascii_alphabetic() || !bytes[len - 1].is_ascii_alphanumeric() { return false; }
    bytes.iter().all(|byte| byte.is_ascii_alphanumeric() || *byte == b'_')
}

fn validate_draft(request: &Value) -> Result<(), String> {
    safe_chat_id(request)?;
    validate_thread(request)?;
    only_keys(request, &["@type", "@extra", "chat_id", "message_thread_id", "draft_message"])?;
    let draft = request.get("draft_message").ok_or("Draft field is required")?;
    if draft.is_null() { return Ok(()); }
    let fields = draft.as_object().ok_or("Draft must be an object")?;
    if fields.len() != 3 || draft.get("@type").and_then(Value::as_str) != Some("draftMessage") {
        return Err("Drafts are text only".into());
    }
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|_| "System clock before Unix epoch")?.as_secs() as i64;
    let date = draft.get("date").and_then(Value::as_i64).unwrap_or(0);
    if date < now - 300 || date > now + 30 {
        return Err("Draft timestamp is outside the allowed window".into());
    }
    let content = draft.get("input_message_text").ok_or("Draft text is required")?;
    let content_fields = content.as_object().ok_or("Draft content must be an object")?;
    if content_fields.len() != 2 || content.get("@type").and_then(Value::as_str) != Some("inputMessageText") {
        return Err("Only plain text drafts are supported".into());
    }
    let text_obj = content.get("text").and_then(Value::as_object).ok_or("Formatted text is required")?;
    if text_obj.len() != 3
        || text_obj.get("@type").and_then(Value::as_str) != Some("formattedText")
        || text_obj.get("entities").and_then(Value::as_array).is_none_or(|items| !items.is_empty()) {
        return Err("Draft text cannot carry entities".into());
    }
    let text = text_obj.get("text").and_then(Value::as_str).unwrap_or("");
    if text.trim().is_empty() || text.chars().count() > 4096
        || text.chars().any(|ch| ch.is_control() && ch != '\n' && ch != '\t') {
        return Err("Draft must contain 1 to 4096 visible characters".into());
    }
    Ok(())
}

fn validate_list_move(request: &Value) -> Result<(), String> {
    safe_chat_id(request)?;
    let list = request.get("chat_list").ok_or("Chat list is required")?;
    let kind = list.get("@type").and_then(Value::as_str).unwrap_or("");
    let fields = list.as_object().ok_or("Chat list must be an object")?;
    if fields.len() != 1 || (kind != "chatListMain" && kind != "chatListArchive") {
        return Err("Chats can only move between main and archive".into());
    }
    only_keys(request, &["@type", "@extra", "chat_id", "chat_list"])
}

fn validate_public_chat(request: &Value) -> Result<(), String> {
    let name = request.get("username").and_then(Value::as_str).unwrap_or("");
    if !username_ok(name) { return Err("Invalid public username".into()); }
    only_keys(request, &["@type", "@extra", "username"])
}

fn validate_forum_topics(request: &Value) -> Result<(), String> {
    safe_chat_id(request)?;
    let limit = request.get("limit").and_then(Value::as_i64).unwrap_or(0);
    if request.get("query").and_then(Value::as_str) != Some("")
        || request.get("offset_date").and_then(Value::as_i64) != Some(0)
        || request.get("offset_message_id").and_then(Value::as_i64) != Some(0)
        || request.get("offset_message_thread_id").and_then(Value::as_i64) != Some(0)
        || !(1..=20).contains(&limit) {
        return Err("Forum topic page is fixed".into());
    }
    only_keys(request, &[
        "@type", "@extra", "chat_id", "query", "offset_date",
        "offset_message_id", "offset_message_thread_id", "limit"
    ])
}

fn validate_membership(request: &Value) -> Result<(), String> {
    safe_chat_id(request)?;
    only_keys(request, &["@type", "@extra", "chat_id"])
}

/// The frontend never chooses filesystem paths. Only the native OS picker
/// selects files, then the trusted Rust layer constructs the TDLib request.
/// This is not a file conversion or content validation mechanism.
fn local_attachment_message(chat_id: i64, kind: &str, path: &Path) -> Result<Value, String> {
    if chat_id == 0 { return Err("Select a Telegram chat first".into()); }
    if !path.is_absolute() { return Err("Attachment must be an absolute filesystem path".into()); }
    let file = json!({"@type": "inputFileLocal", "path": path.to_string_lossy()});
    let caption = json!({"@type": "formattedText", "text": "", "entities": []});
    let content = match kind {
        "document" => json!({
            "@type": "inputMessageDocument", "document": file,
            "disable_content_type_detection": false, "caption": caption
        }),
        "photo" => json!({
            "@type": "inputMessagePhoto", "photo": file,
            "added_sticker_file_ids": [], "width": 0, "height": 0,
            "caption": caption, "show_caption_above_media": false, "has_spoiler": false
        }),
        "video" => json!({
            "@type": "inputMessageVideo", "video": file, "duration": 0,
            "width": 0, "height": 0, "supports_streaming": true,
            "caption": caption, "show_caption_above_media": false, "has_spoiler": false
        }),
        "audio" => json!({
            "@type": "inputMessageAudio", "audio": file, "duration": 0,
            "title": "", "performer": "", "caption": caption
        }),
        "animation" => json!({
            "@type": "inputMessageAnimation", "animation": file, "duration": 0,
            "width": 0, "height": 0, "added_sticker_file_ids": [],
            "caption": caption, "show_caption_above_media": false, "has_spoiler": false
        }),
        _ => return Err("Unsupported attachment category".into())
    };
    Ok(json!({
        "@type": "sendMessage", "@extra": format!("attachment:{kind}"),
        "chat_id": chat_id, "input_message_content": content
    }))
}

#[tauri::command]
pub fn telegram_pick_attachment(app: AppHandle, chat_id: i64, kind: String) -> Result<(), String> {
    if chat_id == 0 { return Err("Select a Telegram chat first".into()); }
    if !matches!(kind.as_str(), "document" | "photo" | "video" | "audio" | "animation") {
        return Err("Unsupported attachment category".into());
    }
    let mut dialog = tauri::api::dialog::FileDialogBuilder::new()
        .set_title("Избери файл за изпращане в Telegram");
    dialog = match kind.as_str() {
        "photo" => dialog.add_filter("Снимки", &["jpg", "jpeg", "png", "webp"]),
        "video" => dialog.add_filter("Видео", &["mp4", "mov", "mkv", "webm"]),
        "audio" => dialog.add_filter("Аудио", &["mp3", "m4a", "flac", "ogg", "wav"]),
        "animation" => dialog.add_filter("GIF анимация", &["gif", "mp4"]),
        _ => dialog,
    };
    let handle = app.clone();
    dialog.pick_file(move |selected| {
        if let Some(path) = selected {
            if !path.is_file() {
                let _ = handle.emit_all("telegram:file-error", "Selected file is unavailable");
                return;
            }
            // A filter is a convenience, not a security boundary. Reject mismatched
            // extensions; TDLib is responsible for validating the file contents.
            if kind != "document" {
                let extension = path.extension().and_then(|value| value.to_str())
                    .unwrap_or("").to_ascii_lowercase();
                let valid = match kind.as_str() {
                    "photo" => ["jpg", "jpeg", "png", "webp"].contains(&extension.as_str()),
                    "video" => ["mp4", "mov", "mkv", "webm"].contains(&extension.as_str()),
                    "audio" => ["mp3", "m4a", "flac", "ogg", "wav"].contains(&extension.as_str()),
                    "animation" => ["gif", "mp4"].contains(&extension.as_str()),
                    _ => false,
                };
                if !valid {
                    let _ = handle.emit_all("telegram:file-error", "File extension does not match the selected attachment type");
                    return;
                }
            }
            let outcome = local_attachment_message(chat_id, &kind, &path)
                .and_then(|req| handle.state::<TelegramBridge>().send(req));
            if let Err(error) = outcome {
                let _ = handle.emit_all("telegram:file-error", error);
            }
        }
    });
    Ok(())
}

/// Compatibility entry point for older UI builds.
#[tauri::command]
pub fn telegram_pick_document(app: AppHandle, chat_id: i64) -> Result<(), String> {
    telegram_pick_attachment(app, chat_id, "document".into())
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
    crate::profiles::ensure_active(&state.app_data, &state.launched_profile_id)?;
    let selected_root = crate::profiles::active_directory(&state.app_data, &state.launched_profile_id)?;
    let profile = tdlib_profile_directory(&selected_root, use_test_dc);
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
        "use_secret_chats": true,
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
        assert!(allowed_request("setOption"));
        assert!(allowed_request("activateStoryStealthMode"));
        assert!(allowed_request("editMessageText"));
        assert!(allowed_request("deleteMessages"));
        assert!(allowed_request("searchChatMessages"));
        assert!(allowed_request("searchMessages"));
        assert!(allowed_request("searchSecretMessages"));
        assert!(allowed_request("createNewSecretChat"));
        assert!(allowed_request("searchChatsOnServer"));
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
            "resendAuthenticationCode",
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

    #[test]
    fn chat_organization_requests_stay_narrow() {
        assert!(allowed_request("getChatFolders"));
        assert!(allowed_request("toggleChatIsPinned"));
        assert!(allowed_request("setChatNotificationSettings"));
        assert!(allowed_request("createPrivateChat"));
        let pin = json!({
            "@type": "toggleChatIsPinned",
            "chat_list": {"@type": "chatListArchive"},
            "chat_id": 5,
            "is_pinned": false
        });
        assert!(validate_pin(&pin).is_ok());
        let forced = json!({"@type":"createPrivateChat","user_id":4,"force":true});
        assert!(validate_private_chat(&forced).is_err());
        let mute = json!({
            "@type":"setChatNotificationSettings",
            "chat_id":5,
            "notification_settings":{
                "@type":"chatNotificationSettings",
                "use_default_mute_for":false,
                "mute_for":365*86400,
                "use_default_sound":true,
                "sound_id":0,
                "use_default_show_preview":true,
                "show_preview":false,
                "use_default_disable_pinned_message_notifications":true,
                "disable_pinned_message_notifications":false,
                "use_default_disable_mention_notifications":true,
                "disable_mention_notifications":false
            }
        });
        assert!(validate_mute(&mute).is_ok());
        let mut bad = mute.clone();
        bad["notification_settings"]["mute_for"] = json!(10);
        assert!(validate_mute(&bad).is_err());
        assert!(allowed_request("sendChatAction"));
        assert!(allowed_request("setChatDraftMessage"));
        assert!(allowed_request("addChatToList"));
        assert!(allowed_request("searchPublicChat"));
        assert!(allowed_request("getForumTopics"));
        assert!(allowed_request("joinChat"));
        assert!(allowed_request("leaveChat"));
        let typing = json!({
            "@type":"sendChatAction","chat_id":-100,"message_thread_id":0,
            "action":{"@type":"chatActionTyping"}
        });
        assert!(validate_chat_action(&typing).is_ok());
        let game = json!({
            "@type":"sendChatAction","chat_id":1,"message_thread_id":0,
            "action":{"@type":"chatActionStartPlayingGame"}
        });
        assert!(validate_chat_action(&game).is_err());
        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs() as i64;
        let draft = json!({
            "@type":"setChatDraftMessage","chat_id":5,"message_thread_id":0,
            "draft_message":{
                "@type":"draftMessage","date":now,
                "input_message_text":{"@type":"inputMessageText","text":{"@type":"formattedText","text":"чернова","entities":[]}}
            }
        });
        assert!(validate_draft(&draft).is_ok());
        let clear = json!({"@type":"setChatDraftMessage","chat_id":5,"message_thread_id":0,"draft_message":null});
        assert!(validate_draft(&clear).is_ok());
        let moved = json!({"@type":"addChatToList","chat_id":5,"chat_list":{"@type":"chatListArchive"}});
        assert!(validate_list_move(&moved).is_ok());
        let folder = json!({"@type":"addChatToList","chat_id":5,"chat_list":{"@type":"chatListFolder","chat_folder_id":1}});
        assert!(validate_list_move(&folder).is_err());
        assert!(validate_public_chat(&json!({"@type":"searchPublicChat","username":"telegram"})).is_ok());
        assert!(validate_public_chat(&json!({"@type":"searchPublicChat","username":"@nope"})).is_err());
        let topics = json!({
            "@type":"getForumTopics","chat_id":-100,"query":"","offset_date":0,
            "offset_message_id":0,"offset_message_thread_id":0,"limit":20
        });
        assert!(validate_forum_topics(&topics).is_ok());
        assert!(validate_membership(&json!({"@type":"joinChat","chat_id":-100})).is_ok());
        assert!(validate_membership(&json!({"@type":"leaveChat","chat_id":-100,"revoke":true})).is_err());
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

#[cfg(test)]
mod advanced_messaging_tests {
    use super::*;

    #[test]
    fn safe_user_reactions_allow_only_standard_emoji() {
        let good = json!({"chat_id": 99, "message_id": 52,
            "reaction_type":{"@type":"reactionTypeEmoji","emoji":"👍"},
            "is_big":false,"update_recent_reactions":true});
        assert!(validate_reaction_request(&good, "addMessageReaction").is_ok());
        let paid = json!({"chat_id":99, "message_id":52,
            "reaction_type":{"@type":"reactionTypePaid"}});
        assert!(validate_reaction_request(&paid, "addMessageReaction").is_err());
        let empty = json!({"chat_id":99, "message_id":52,
            "reaction_type":{"@type":"reactionTypeEmoji","emoji":""}});
        assert!(validate_reaction_request(&empty, "removeMessageReaction").is_err());
    }

    #[test]
    fn forwarding_checks_order_and_targets() {
        let good = json!({"chat_id":11,"from_chat_id":22,"message_ids":[10,11],
            "send_copy":false,"remove_caption":false});
        assert!(validate_forward_request(&good).is_ok());
        let mut bad = good.clone();
        bad["message_ids"] = json!([11, 10]);
        assert!(validate_forward_request(&bad).is_err());
        bad["message_ids"] = json!([11, 11]);
        assert!(validate_forward_request(&bad).is_err());
        bad["chat_id"] = json!(0);
        assert!(validate_forward_request(&bad).is_err());
    }

    #[test]
    fn native_attachment_builder_does_not_expose_local_paths_to_renderer() {
        let selected = std::env::temp_dir().join("sample.gif");
        for (kind, expected) in [
            ("document","inputMessageDocument"), ("photo","inputMessagePhoto"),
            ("video","inputMessageVideo"), ("audio","inputMessageAudio"),
            ("animation","inputMessageAnimation")
        ] {
            let req = local_attachment_message(42, kind, &selected).unwrap();
            assert_eq!(req["input_message_content"]["@type"], expected);
            assert_eq!(req["chat_id"], 42);
        }
        assert!(local_attachment_message(42, "exe", &selected).is_err());
        assert!(local_attachment_message(0, "photo", &selected).is_err());
        assert!(local_attachment_message(42, "photo", Path::new("relative.png")).is_err());
    }
}

#[cfg(test)]
mod scheduled_send_options_tests {
    use super::*;
    #[test]
    fn only_valid_one_time_schedules_are_admitted() {
        let now=1_795_910_400i64;
        assert!(validate_send_options(&json!({}),now).is_ok());
        let valid=json!({"options":{
            "@type":"messageSendOptions",
            "scheduling_state":{
                "@type":"messageSchedulingStateSendAtDate",
                "send_date":now+3600,"repeat_period":0
            }
        }});
        assert!(validate_send_options(&valid,now).is_ok());
        let mut early=valid.clone();
        early["options"]["scheduling_state"]["send_date"]=json!(now+59);
        assert!(validate_send_options(&early,now).is_err());
        let mut far=valid.clone();
        far["options"]["scheduling_state"]["send_date"]=json!(now+367*86400+1);
        assert!(validate_send_options(&far,now).is_err());
        let mut repeat=valid.clone();
        repeat["options"]["scheduling_state"]["repeat_period"]=json!(86400);
        assert!(validate_send_options(&repeat,now).is_err());
        let mut paid=valid.clone();
        paid["options"]["allow_paid_broadcast"]=json!(true);
        assert!(validate_send_options(&paid,now).is_err());
        let mut stars=valid.clone();
        stars["options"]["paid_message_star_count"]=json!(100);
        assert!(validate_send_options(&stars,now).is_err());
        let mut only_preview=valid.clone();
        only_preview["options"]["only_preview"]=json!(true);
        assert!(validate_send_options(&only_preview,now).is_err());
        let mut wrong=valid.clone();
        wrong["options"]["scheduling_state"]["@type"]=json!("messageSchedulingStateSendWhenOnline");
        assert!(validate_send_options(&wrong,now).is_err());
        assert!(validate_send_options(&json!({"options":null}),now).is_err());
    }
}


#[cfg(test)]
mod global_search_and_secret_chat_tests {
    use super::*;

    fn global(query:&str, offset:&str)->Value {
        json!({"@type":"searchMessages","query":query,"offset":offset,
            "limit":40,"min_date":0,"max_date":0})
    }
    #[test]
    fn genuine_tdlib_global_search_is_bounded_and_opaque_cursor_safe() {
        assert!(validate_global_search(&global("съобщение", ""),"searchMessages").is_ok());
        assert!(validate_global_search(&global("съобщение", "opaque+/cursor=="),"searchMessages").is_ok());
        assert!(validate_global_search(&global(" ",""),"searchMessages").is_err());
        assert!(validate_global_search(&global("x".repeat(201).as_str(),""),"searchMessages").is_err());
        assert!(validate_global_search(&global("hello","x".repeat(2049).as_str()),"searchMessages").is_err());
        assert!(validate_global_search(&global("hello","bad\n"),"searchMessages").is_err());
        let mut injected=global("hello","");
        injected["filter"]=json!({"@type":"searchMessagesFilterPinned"});
        assert!(validate_global_search(&injected,"searchMessages").is_err());
        let mut oversized=global("hello","");
        oversized["limit"]=json!(101);
        assert!(validate_global_search(&oversized,"searchMessages").is_err());
        let mut history=global("hello","");
        history["min_date"]=json!(1);
        assert!(validate_global_search(&history,"searchMessages").is_err());
    }
    #[test]
    fn secret_chat_search_is_not_cloud_global_search() {
        let secret=json!({"@type":"searchSecretMessages","query":"test",
            "offset":"","limit":30,"chat_id":42});
        assert!(validate_global_search(&secret,"searchSecretMessages").is_ok());
        assert!(validate_global_search(&secret,"searchMessages").is_err());
        let mut negative=secret.clone();
        negative["chat_id"]=json!(-198);
        assert!(validate_global_search(&negative,"searchSecretMessages").is_ok(),
            "Secret chat TDLib IDs can be negative");
        let mut zero=secret.clone();
        zero["chat_id"]=json!(0);
        assert!(validate_global_search(&zero,"searchSecretMessages").is_err());
        let mut invalid=secret.clone();
        invalid["chat_id"]=json!((1_i64 << 53) + 10);
        assert!(validate_global_search(&invalid,"searchSecretMessages").is_err());
        assert!(!allowed_request("closeSecretChat"));
        assert!(!allowed_request("discardCall"));
    }
}
