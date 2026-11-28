//! Explicitly user-approved data-only message-template extensions.
//! There is NO plugin script execution, WASI, network import, or Telegram
//! send permission. Arbitrary native/JS plugins stay disabled pending audit.

use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
#[cfg(unix)]
use std::os::unix::fs::OpenOptionsExt;
use tauri::{AppHandle, Manager, State};
use crate::profiles::{self, ProfileStore};

const MAX_MANIFEST_BYTES: usize = 32 * 1024;
const MAX_MANIFESTS: usize = 32;
const MAX_TEMPLATES: usize = 24;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct MessageTemplate {
    id: String,
    label: String,
    text: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct TemplateManifest {
    schema_version: u32,
    id: String,
    name: String,
    version: String,
    templates: Vec<MessageTemplate>,
}

fn identifier(value: &str) -> bool {
    (3..=64).contains(&value.len())
        && value.bytes().all(|x| x.is_ascii_lowercase() || x.is_ascii_digit() || x == b'-')
        && !value.starts_with('-')
        && !value.ends_with('-')
        && !value.as_bytes().windows(2).any(|pair| pair == b"--")
}

fn short_printable(value: &str, limit: usize) -> bool {
    !value.trim().is_empty()
        && value.chars().count() <= limit
        && !value.chars().any(char::is_control)
}

fn parse_manifest(raw: &[u8]) -> Result<TemplateManifest, String> {
    if raw.is_empty() || raw.len() > MAX_MANIFEST_BYTES {
        return Err("Template extension file must be 1 to 32768 bytes".into());
    }
    let manifest: TemplateManifest = serde_json::from_slice(raw)
        .map_err(|_| "Template extension JSON does not match the allowed schema")?;
    if manifest.schema_version != 1 || !identifier(&manifest.id)
        || !short_printable(&manifest.name, 64)
        || !short_printable(&manifest.version, 32)
        || manifest.templates.is_empty() || manifest.templates.len() > MAX_TEMPLATES {
        return Err("Template extension metadata or number of templates is invalid".into());
    }
    let mut ids = HashSet::new();
    for entry in &manifest.templates {
        if !identifier(&entry.id) || !ids.insert(entry.id.as_str())
            || !short_printable(&entry.label, 64)
            || entry.text.trim().is_empty()
            || entry.text.chars().count() > 4096
            || entry.text.chars().any(|ch| ch.is_control() && ch != '\n' && ch != '\t') {
            return Err("Template extension contains invalid or duplicated template".into());
        }
    }
    Ok(manifest)
}

fn extension_dir(app_data: &Path) -> PathBuf { app_data.join("extensions").join("templates") }

fn manifest_dir(app_data: &Path) -> Result<PathBuf, String> {
    let directory = extension_dir(app_data);
    if let Ok(info) = fs::symlink_metadata(&directory) {
        if info.file_type().is_symlink() {
            return Err("Template extensions directory must not be a symlink".into());
        }
    }
    Ok(directory)
}

fn disabled_marker(directory: &Path, id: &str) -> Result<bool, String> {
    if !identifier(id) {
        return Err("Invalid extension identifier".into());
    }
    let marker = directory.join(format!(".{id}.disabled"));
    match fs::symlink_metadata(&marker) {
        Ok(meta) if meta.file_type().is_file() => Ok(true),
        Ok(_) => Err("Extension state must be a regular file".into()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(format!("Cannot read extension state: {error}")),
    }
}

fn set_enabled(app_data: &Path, id: &str, enabled: bool) -> Result<(), String> {
    if !identifier(id) {
        return Err("Invalid extension identifier".into());
    }
    let directory = manifest_dir(app_data)?;
    let path = directory.join(format!("{id}.json"));
    let file_type = fs::symlink_metadata(&path)
        .map_err(|_| "Unknown extension".to_owned())?.file_type();
    if !file_type.is_file() {
        return Err("Extension manifest is not a regular file".into());
    }
    let marker = directory.join(format!(".{id}.disabled"));
    let currently_disabled = disabled_marker(&directory, id)?;
    if enabled && currently_disabled {
        fs::remove_file(&marker).map_err(|error| format!("Cannot enable extension: {error}"))?;
    } else if !enabled && !currently_disabled {
        let mut options = OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        options.mode(0o600);
        options.open(&marker).map_err(|error| format!("Cannot disable extension: {error}"))?
            .sync_all().map_err(|error| format!("Cannot save extension state: {error}"))?;
    }
    Ok(())
}

fn list_templates(app_data: &Path) -> Result<Value, String> {
    let directory = manifest_dir(app_data)?;
    if !directory.exists() {
        return Ok(json!({"templates": [], "plugins": []}));
    }
    let mut entries = Vec::new();
    for entry in fs::read_dir(&directory).map_err(|e| format!("Cannot list extensions: {e}"))? {
        let entry = entry.map_err(|e| e.to_string())?;
        if entry.path().extension().and_then(|x| x.to_str()) != Some("json") { continue; }
        if entry.file_type().map_err(|e| e.to_string())?.is_symlink() {
            return Err("Symlinked template manifests are not allowed".into());
        }
        entries.push(entry.path());
        if entries.len() > MAX_MANIFESTS {
            return Err("Too many local template extension files".into());
        }
    }
    entries.sort();
    let mut output = Vec::new();
    let mut plugins = Vec::new();
    let mut plugin_ids = HashSet::new();
    for path in entries {
        let size = fs::metadata(&path).map_err(|e| e.to_string())?.len();
        if size == 0 || size > MAX_MANIFEST_BYTES as u64 {
            return Err("Template extension file exceeds size limit".into());
        }
        let raw = fs::read(&path).map_err(|e| e.to_string())?;
        let manifest = parse_manifest(&raw)?;
        if !plugin_ids.insert(manifest.id.clone()) {
            return Err("Duplicate template extension ID".into());
        }
        let enabled = !disabled_marker(&directory, &manifest.id)?;
        plugins.push(json!({
            "id": manifest.id.clone(),
            "name": manifest.name.clone(),
            "enabled": enabled,
        }));
        if !enabled { continue; }
        for template in manifest.templates {
            output.push(json!({
                "plugin_id": manifest.id.clone(),
                "plugin_name": manifest.name.clone(),
                "template_id": template.id,
                "label": template.label,
                "text": template.text,
            }));
        }
    }
    Ok(json!({"templates": output, "plugins": plugins}))
}

fn import_manifest(app_data: &Path, selected_file: &Path) -> Result<String, String> {
    if !selected_file.is_file() {
        return Err("Selected template extension is not a file".into());
    }
    let size = fs::metadata(selected_file).map_err(|e| e.to_string())?.len();
    if size == 0 || size > MAX_MANIFEST_BYTES as u64 {
        return Err("Selected extension exceeds 32768 bytes".into());
    }
    let bytes = fs::read(selected_file).map_err(|e| e.to_string())?;
    let manifest = parse_manifest(&bytes)?;
    let directory = manifest_dir(app_data)?;
    fs::create_dir_all(&directory).map_err(|e| format!("Cannot store template extension: {e}"))?;
    let destination = directory.join(format!("{}.json", manifest.id));
    let mut opts = OpenOptions::new();
    opts.write(true).create_new(true);
    #[cfg(unix)]
    opts.mode(0o600);
    let mut file = opts.open(&destination)
        .map_err(|_| "This extension already exists or could not be saved")?;
    if let Err(error) = file.write_all(&bytes).and_then(|_| file.sync_all()) {
        drop(file);
        let _ = fs::remove_file(&destination);
        return Err(format!("Cannot save template extension: {error}"));
    }
    Ok(manifest.id)
}

#[tauri::command]
pub fn telegram_template_extensions(state: State<'_, ProfileStore>) -> Result<Value, String> {
    state.ensure_current()?;
    list_templates(&state.active_directory()?)
}

#[tauri::command]
pub fn telegram_set_template_extension_enabled(
    state: State<'_, ProfileStore>,
    plugin_id: String,
    enabled: bool,
) -> Result<Value, String> {
    state.ensure_current()?;
    let directory = state.active_directory()?;
    set_enabled(&directory, &plugin_id, enabled)?;
    list_templates(&directory)
}

#[tauri::command]
pub fn telegram_import_template_extension(app: AppHandle, state: State<'_, ProfileStore>) -> Result<(), String> {
    state.ensure_current()?;
    let root = state.active_directory()?;
    let launched_id = state.launched_id().to_owned();
    let app_data = app.path_resolver().app_data_dir()
        .ok_or("Could not determine private application data directory")?;
    let handle = app.clone();
    tauri::api::dialog::FileDialogBuilder::new()
        .set_title("Избери JSON шаблони за съобщения")
        .add_filter("JSON шаблони", &["json"])
        .pick_file(move |file| {
            if let Some(path) = file {
                let result = profiles::ensure_active(&app_data, &launched_id)
                    .and_then(|_| import_manifest(&root, &path));
                let event = match result {
                    Ok(id) => json!({ "ok": true, "plugin_id": id }),
                    Err(error) => json!({ "ok": false, "error": error })
                };
                let _ = handle.emit_all("telegram:template-extension", event);
            }
        });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> Vec<u8> {
        r#"{"schema_version":1,"id":"starter-templates","name":"Стартови шаблони","version":"1.0.0","templates":[{"id":"hello","label":"Поздрав","text":"Здравей!\nКак си?"}]}"#.as_bytes().to_vec()
    }

    #[test]
    fn accepts_data_only_template_manifest() {
        let result = parse_manifest(&sample()).unwrap();
        assert_eq!(result.id, "starter-templates");
        assert_eq!(result.templates.len(), 1);
    }

    #[test]
    fn denies_arbitrary_capabilities_or_js_code_fields() {
        let raw = br#"{"schema_version":1,"id":"hacker-plugin","name":"Hacker","version":"1","permissions":["telegram.send"],"templates":[{"id":"unsafe","label":"Bad","text":"X"}]}"#;
        assert!(parse_manifest(raw).is_err());
    }

    #[test]
    fn invalid_ids_and_duplicate_templates_are_refused() {
        let input = String::from_utf8(sample()).unwrap().replace("starter-templates", "../evil");
        assert!(parse_manifest(input.as_bytes()).is_err());
        let repeated = r#"{"schema_version":1,"id":"sample","name":"Test","version":"1","templates":[{"id":"same","label":"One","text":"Text"},{"id":"same","label":"Two","text":"Text"}]}"#;
        assert!(parse_manifest(repeated.as_bytes()).is_err());
    }

    #[test]
    fn scripts_are_never_executed_and_templates_must_be_plain_data() {
        assert!(!identifier("../escape"));
        assert!(!identifier("Bad_Name"));
        assert!(!short_printable("bad\nname", 64));
        let raw = r#"{"schema_version":1,"id":"data-only","name":"X","version":"1","templates":[{"id":"template-one","label":"Button","text":"<img onerror=alert(1)>"}]}"#;
        assert!(parse_manifest(raw.as_bytes()).is_ok());
        // The renderer inserts only a text string into the composer, never HTML.
    }

    #[test]
    fn templates_are_isolated_across_telegram_profiles() {
        let parent = std::env::temp_dir().join("dyrakdgram-template-path-isolation");
        let account_a = parent.join("accounts").join("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
        let account_b = parent.join("accounts").join("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");
        assert_ne!(extension_dir(&account_a), extension_dir(&account_b));
        assert!(extension_dir(&account_a).starts_with(&account_a));
        assert!(extension_dir(&account_b).starts_with(&account_b));
    }

    #[test]
    fn enabled_state_is_scoped_to_profile_and_respects_symlink_defence() {
        let salt = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let root = std::env::temp_dir().join(format!("dyrak-plugin-test-{}-{salt}",
            std::process::id()));
        let profile_a = root.join("a");
        let profile_b = root.join("b");
        for profile in [&profile_a, &profile_b] {
            let directory = manifest_dir(profile).unwrap();
            fs::create_dir_all(&directory).unwrap();
            fs::write(directory.join("starter-templates.json"), sample()).unwrap();
        }
        assert_eq!(list_templates(&profile_a).unwrap()["plugins"][0]["enabled"], true);
        set_enabled(&profile_a, "starter-templates", false).unwrap();
        let hidden = list_templates(&profile_a).unwrap();
        assert_eq!(hidden["templates"].as_array().unwrap().len(), 0);
        assert_eq!(hidden["plugins"][0]["enabled"], false);
        assert_eq!(list_templates(&profile_b).unwrap()["plugins"][0]["enabled"], true);
        set_enabled(&profile_a, "starter-templates", true).unwrap();
        assert_eq!(list_templates(&profile_a).unwrap()["templates"].as_array().unwrap().len(), 1);
        assert!(set_enabled(&profile_a, "../evil", false).is_err());
        assert!(set_enabled(&profile_a, "unknown", false).is_err());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn shared_cross_platform_manifest_vectors_agree() {
        let fixtures: Value = serde_json::from_str(
            include_str!("../../shared/plugins/test_vectors.json")).unwrap();
        for entry in fixtures["valid"].as_array().unwrap() {
            let raw = entry["raw"].as_str().unwrap();
            assert!(parse_manifest(raw.as_bytes()).is_ok(), "valid vector: {entry:?}");
        }
        for entry in fixtures["invalid"].as_array().unwrap() {
            let raw = entry["raw"].as_str().unwrap();
            assert!(parse_manifest(raw.as_bytes()).is_err(), "invalid vector: {entry:?}");
        }
    }

    #[test]
    fn overly_large_or_non_json_extensions_are_rejected() {
        assert!(parse_manifest(&vec![b'x'; 40_000]).is_err());
        assert!(parse_manifest(b"this-is-not-json").is_err());
    }

    #[test]
    fn empty_directory_has_no_executable_plugins() {
        let directory = std::env::temp_dir().join("dyrakdgram-uninstalled-extensions-test");
        let result = list_templates(&directory).unwrap();
        assert_eq!(result["templates"].as_array().unwrap().len(), 0);
    }
}
