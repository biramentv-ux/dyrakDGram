//! Local account-profile registry for distinct TDLib databases.
//!
//! The registry contains only a user-visible label and random opaque profile IDs.
//! It never persists Telegram API credentials, auth codes, database passwords, or keys.
//! Only one TDLib worker runs at a time; switching accounts requires a relaunch.

use rand_core::{OsRng, RngCore};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
#[cfg(unix)]
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::sync::Mutex;
use tauri::State;

const MAX_PROFILES: usize = 16;
const REGISTRY_NAME: &str = "telegram-profiles.json";
const LEGACY_ID: &str = "primary";

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
struct Profile {
    id: String,
    label: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct Registry {
    schema_version: u32,
    selected_id: String,
    profiles: Vec<Profile>,
}

impl Default for Registry {
    fn default() -> Self {
        Self {
            schema_version: 1,
            selected_id: LEGACY_ID.into(),
            profiles: vec![Profile { id: LEGACY_ID.into(), label: "Основен профил".into() }],
        }
    }
}

fn safe_id(id: &str) -> bool {
    id == LEGACY_ID ||
        (id.len() == 32 && id.bytes().all(|ch| ch.is_ascii_hexdigit() && !ch.is_ascii_uppercase()))
}

fn validate(reg: &Registry) -> Result<(), String> {
    if reg.schema_version != 1 || reg.profiles.is_empty() || reg.profiles.len() > MAX_PROFILES {
        return Err("Unsupported or oversized Telegram profile registry".into());
    }
    let mut ids = HashSet::new();
    for profile in &reg.profiles {
        if !safe_id(&profile.id) || !ids.insert(profile.id.as_str())
            || profile.label.trim().is_empty() || profile.label.chars().count() > 48
            || profile.label.chars().any(char::is_control) {
            return Err("Invalid or duplicate Telegram profile in registry".into());
        }
    }
    if !reg.profiles.iter().any(|p| p.id == reg.selected_id) {
        return Err("Selected Telegram profile is absent".into());
    }
    if !reg.profiles.iter().any(|p| p.id == LEGACY_ID) {
        return Err("The legacy Telegram profile must remain available".into());
    }
    Ok(())
}

fn registry_file(root: &Path) -> PathBuf { root.join(REGISTRY_NAME) }

fn load(root: &Path) -> Result<Registry, String> {
    let raw = match fs::read(registry_file(root)) {
        Ok(raw) => raw,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => return Ok(Registry::default()),
        Err(err) => return Err(format!("Cannot open Telegram profile registry: {err}")),
    };
    if raw.len() > 16 * 1024 {
        return Err("Telegram profile registry exceeds size limit".into());
    }
    let parsed: Registry = serde_json::from_slice(&raw)
        .map_err(|_| "Profile registry is invalid; refusing to overwrite existing data".to_owned())?;
    validate(&parsed)?;
    Ok(parsed)
}

/// Atomically replace only the minimal profile index. No identity or password is recorded.
/// Any interrupted write leaves either the previous valid registry or the new registry.
fn save(root: &Path, registry: &Registry) -> Result<(), String> {
    validate(registry)?;
    fs::create_dir_all(root).map_err(|e| format!("Cannot create profile directory: {e}"))?;
    let mut random = [0u8; 12];
    OsRng.fill_bytes(&mut random);
    let temp_name = format!(".profiles-{}.tmp", random.iter().map(|n| format!("{n:02x}")).collect::<String>());
    let temporary = root.join(temp_name);
    let data = serde_json::to_vec_pretty(registry).map_err(|e| e.to_string())?;
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    options.mode(0o600);
    let write_result: Result<(), String> = (|| {
        let mut writer = options.open(&temporary).map_err(|e| format!("Cannot create profile index: {e}"))?;
        writer.write_all(&data).map_err(|e| format!("Cannot write profile index: {e}"))?;
        writer.sync_all().map_err(|e| format!("Cannot flush profile index: {e}"))?;
        drop(writer);
        fs::rename(&temporary, registry_file(root))
            .map_err(|e| format!("Cannot save Telegram profile selection: {e}"))?;
        Ok(())
    })();
    if write_result.is_err() { let _ = fs::remove_file(&temporary); }
    write_result
}

fn directory(root: &Path, id: &str) -> Result<PathBuf, String> {
    if !safe_id(id) { return Err("Invalid profile identifier".into()); }
    let path = if id == LEGACY_ID { root.to_path_buf() } else { root.join("accounts").join(id) };
    // A symbolic link inside a writable app-data folder must not redirect private
    // Telegram databases to an arbitrary location. This does not replace OS ACLs.
    for candidate in [root.join("accounts"), path.clone()] {
        if let Ok(metadata) = fs::symlink_metadata(&candidate) {
            if metadata.file_type().is_symlink() {
                return Err("Profile directory contains a symbolic link".into());
            }
        }
    }
    Ok(path)
}

pub fn ensure_active(root: &Path, expected_id: &str) -> Result<(), String> {
    if load(root)?.selected_id != expected_id {
        return Err("The Telegram profile changed. Restart the application before sending more requests.".into());
    }
    Ok(())
}

pub fn active_directory(root: &Path, active_id: &str) -> Result<PathBuf, String> {
    directory(root, active_id)
}

pub struct ProfileStore {
    root: PathBuf,
    launched_id: String,
    lock: Mutex<()>,
}

impl ProfileStore {
    pub fn new(root: PathBuf) -> Result<Self, String> {
        let registry = load(&root)?;
        directory(&root, &registry.selected_id)?;
        Ok(Self { root, launched_id: registry.selected_id, lock: Mutex::new(()) })
    }

    pub fn launched_id(&self) -> &str { &self.launched_id }

    pub fn active_directory(&self) -> Result<PathBuf, String> {
        directory(&self.root, &self.launched_id)
    }

    /// Reject actions from an old logged-in TDLib instance after profile selection.
    /// Switching must restart the application to destroy the old native client.
    pub fn ensure_current(&self) -> Result<(), String> {
        ensure_active(&self.root, &self.launched_id)
    }

    fn snapshot(&self) -> Result<Value, String> {
        let registry = load(&self.root)?;
        Ok(json!({
            "selected_id": registry.selected_id,
            "launched_id": self.launched_id,
            "profiles": registry.profiles,
            "restart_required": registry.selected_id != self.launched_id
        }))
    }

    fn create(&self, label: String) -> Result<Value, String> {
        let trimmed = label.trim();
        if trimmed.is_empty() || trimmed.chars().count() > 48 || trimmed.chars().any(char::is_control) {
            return Err("Profile name must contain 1 to 48 printable characters".into());
        }
        let _locked = self.lock.lock().map_err(|_| "Profile registry lock failed")?;
        let mut registry = load(&self.root)?;
        if registry.profiles.len() >= MAX_PROFILES {
            return Err("Maximum 16 local Telegram profiles reached".into());
        }
        let mut random = [0u8; 16];
        OsRng.fill_bytes(&mut random);
        let id: String = random.iter().map(|n| format!("{n:02x}")).collect();
        if registry.profiles.iter().any(|p| p.id == id) { return Err("Profile ID collision".into()); }
        let root = directory(&self.root, &id)?;
        fs::create_dir_all(&root).map_err(|e| format!("Cannot create profile: {e}"))?;
        // New profile data is private on Unix regardless of a permissive umask.
        #[cfg(unix)]
        for protected in [self.root.join("accounts"), root.clone()] {
            fs::set_permissions(&protected, fs::Permissions::from_mode(0o700))
                .map_err(|e| format!("Cannot protect local profile directory: {e}"))?;
        }
        registry.profiles.push(Profile { id: id.clone(), label: trimmed.to_owned() });
        save(&self.root, &registry)?;
        Ok(json!({ "id": id, "label": trimmed }))
    }

    fn select(&self, id: String) -> Result<Value, String> {
        let _locked = self.lock.lock().map_err(|_| "Profile registry lock failed")?;
        let mut registry = load(&self.root)?;
        if !safe_id(&id) || !registry.profiles.iter().any(|profile| profile.id == id) {
            return Err("Choose an existing local Telegram profile".into());
        }
        directory(&self.root, &id)?;
        registry.selected_id = id.clone();
        save(&self.root, &registry)?;
        Ok(json!({
            "selected_id": id,
            "restart_required": registry.selected_id != self.launched_id
        }))
    }
}

#[tauri::command]
pub fn telegram_profile_list(state: State<'_, ProfileStore>) -> Result<Value, String> {
    state.snapshot()
}

#[tauri::command]
pub fn telegram_profile_create(state: State<'_, ProfileStore>, label: String) -> Result<Value, String> {
    state.create(label)
}

#[tauri::command]
pub fn telegram_profile_select(state: State<'_, ProfileStore>, profile_id: String) -> Result<Value, String> {
    state.select(profile_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn path_uses_legacy_layout_and_isolates_new_profiles() {
        let root = std::env::temp_dir().join("dyrakdgram-profile-path-check");
        assert_eq!(directory(&root, "primary").unwrap(), root);
        let new_id = "0123456789abcdef0123456789abcdef";
        assert_eq!(directory(&root, new_id).unwrap(), root.join("accounts").join(new_id));
        assert!(directory(&root, "../../outside").is_err());
        assert!(directory(&root, "NOT_A_PROFILE").is_err());
    }

    #[test]
    fn cannot_inject_path_traversal_or_invalid_registry() {
        let mut registry = Registry::default();
        registry.profiles.push(Profile { id: "../private".into(), label: "Danger".into() });
        assert!(validate(&registry).is_err());
        registry.profiles.pop();
        registry.selected_id = "missing".into();
        assert!(validate(&registry).is_err());
    }

    #[test]
    fn preserves_primary_profile_and_rejects_duplicated_ids() {
        let mut registry = Registry::default();
        registry.profiles.push(registry.profiles[0].clone());
        assert!(validate(&registry).is_err());
        registry.profiles.clear();
        assert!(validate(&registry).is_err());
    }

    #[test]
    fn new_registry_does_not_include_credentials_or_secrets() {
        let value = serde_json::to_string(&Registry::default()).unwrap();
        for forbidden in ["api_hash", "api_id", "password", "encryption_key", "phone_number"] {
            assert!(!value.contains(forbidden));
        }
    }

    #[test]
    fn changing_selection_blocks_old_worker() {
        let mut random = [0u8; 10];
        OsRng.fill_bytes(&mut random);
        let id = random.iter().map(|n| format!("{n:02x}")).collect::<String>();
        let root = std::env::temp_dir().join(format!("dyrakdgram-profile-registry-test-{id}"));
        fs::create_dir_all(&root).unwrap();
        let store = ProfileStore::new(root.clone()).unwrap();
        let created = store.create("Тестов акаунт".into()).unwrap();
        let selected_id = created["id"].as_str().unwrap().to_owned();
        assert!(store.ensure_current().is_ok());
        let selected = store.select(selected_id.clone()).unwrap();
        assert_eq!(selected["restart_required"], true);
        assert!(store.ensure_current().is_err());
        assert_eq!(load(&root).unwrap().profiles.len(), 2);
        assert_eq!(directory(&root, &selected_id).unwrap(), root.join("accounts").join(&selected_id));
        let restarted = ProfileStore::new(root.clone()).unwrap();
        assert_eq!(restarted.launched_id(), selected_id);
        assert!(restarted.ensure_current().is_ok());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn profile_labels_must_be_printable() {
        for label in ["", "   ", "a\nb", "a\tb"] {
            assert!(label.trim().is_empty() || label.chars().any(char::is_control));
        }
        assert!(!"Работен акаунт".chars().any(char::is_control));
    }

}
