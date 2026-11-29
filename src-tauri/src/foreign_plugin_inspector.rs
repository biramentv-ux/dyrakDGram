//! exDesktop format inspection / inert quarantine. NEVER loads or runs Python,
//! ZIP entrypoints, plugin hooks, native libraries or external processes.
//! Keeps selected bytes only after a user-initiated native file picker action.
use crate::profiles::{self, ProfileStore};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::fs::{self, OpenOptions};
use std::io::{Cursor, Read, Write};
#[cfg(unix)]
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};
use zip::ZipArchive;

const MAX_PACKAGE: usize = 8 * 1024 * 1024;
const MAX_ENTRIES: usize = 128;
const MAX_TOTAL_DECOMPRESSED: u64 = 16 * 1024 * 1024;
const MAX_META: u64 = 64 * 1024;
const MAX_INSTALLED: usize = 32;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Report {
    id: String,
    name: String,
    version: String,
    format: String,
    sha256: String,
    bytes: usize,
    status: String,
    execution_permitted: bool,
}

fn recognized(name: &str) -> Option<&'static str> {
    let lower = name.to_ascii_lowercase();
    if lower.ends_with(".plugin") { return Some("plugin"); }
    if lower.ends_with(".elyx") || lower.ends_with(".elyx.zip") { return Some("elyx"); }
    if lower.ends_with(".eaf") || lower.ends_with(".eaf.zip") { return Some("eaf"); }
    None
}

fn safe_id(id: &str) -> bool {
    (3..=64).contains(&id.len()) &&
        id.as_bytes().first().is_some_and(u8::is_ascii_alphabetic) &&
        id.bytes().all(|v| v.is_ascii_alphanumeric() || v == b'_' || v == b'-')
}

fn safe_title(value: &str, max: usize) -> bool {
    !value.trim().is_empty() && value.chars().count() <= max &&
        !value.chars().any(|ch| ch.is_control())
}

// Deliberately tiny literal-only inspector. This is not a Python or YAML
// interpreter: expressions, escapes and nested structures are NEVER executed.
fn plain_scalar(value: &str) -> Option<String> {
    let v = value.trim();
    let v = if (v.starts_with('"') && v.ends_with('"')) ||
        (v.starts_with('\'') && v.ends_with('\'')) {
        if v.len() < 2 { return None; }
        &v[1..v.len()-1]
    } else { v };
    if v.contains('\\') || v.contains('#') || v.contains('\n') || v.contains('\r') ||
        v.contains('\0') { return None; }
    if safe_title(v, 128) { Some(v.to_string()) } else { None }
}

fn python_meta(raw: &str, key: &str) -> Option<String> {
    for line in raw.lines() {
        if line.starts_with(key) {
            if let Some((lhs, rhs)) = line.split_once('=') {
                if lhs.trim() == key && (rhs.trim().starts_with('"') || rhs.trim().starts_with('\'')) {
                    return plain_scalar(rhs);
                }
            }
        }
    }
    None
}

fn structured_meta(raw: &[u8], name: &str, key: &str) -> Option<String> {
    let s = std::str::from_utf8(raw).ok()?.trim_start_matches('\u{feff}');
    if name.ends_with(".json") {
        let v: Value = serde_json::from_str(s).ok()?;
        return v.get(key).and_then(Value::as_str)
            .filter(|v| safe_title(v, 128)).map(str::to_string);
    }
    for line in s.lines() {
        if (line.starts_with(' ') || line.starts_with('\t') || line.starts_with('#')) { continue; }
        if let Some((k, value)) = line.split_once(':') {
            if k.trim() == key { return plain_scalar(value); }
        }
    }
    None
}

fn inspected_archive(bytes: &[u8], format: &str) -> Result<(String, String, String), String> {
    let mut archive = ZipArchive::new(Cursor::new(bytes))
        .map_err(|_| "Invalid Elyx/EAF ZIP container")?;
    // The patched ZIP 9.x API lets us validate that local file headers
    // actually match the central directory before inspecting untrusted
    // plugin metadata. Parsing-only does not justify trusting mismatched
    // headers or overlapping file contents.
    archive.validate_header_consistency()
        .map_err(|_| "Inconsistent Elyx/EAF ZIP local and central headers")?;
    if archive.has_overlapping_files()
        .map_err(|_| "Invalid Elyx/EAF ZIP overlap metadata")? {
        return Err("Overlapping ZIP file data is forbidden".into());
    }
    if archive.len() == 0 || archive.len() > MAX_ENTRIES {
        return Err("Invalid number of archive entries".into());
    }
    let mut names = HashSet::new();
    let mut total = 0u64;
    for i in 0..archive.len() {
        let f = archive.by_index(i).map_err(|_| "Unreadable ZIP entry")?;
        let entry = f.name()
            .map_err(|_| "Invalid Elyx/EAF ZIP member name")?.to_string();
        if f.enclosed_name().is_none() || entry.starts_with('/') ||
            entry.contains('\\') || entry.contains(':') ||
            !names.insert(entry.to_ascii_lowercase()) {
            return Err("Unsafe, duplicate, or escaping ZIP path".into());
        }
        if f.is_symlink() ||
            f.unix_mode().is_some_and(|mode| (mode & 0o170000) == 0o120000) {
            return Err("ZIP symlinks are forbidden".into());
        }
        total = total.checked_add(f.size()).ok_or("ZIP size overflow")?;
        if total > MAX_TOTAL_DECOMPRESSED || f.size() > MAX_PACKAGE as u64 {
            return Err("ZIP decompression quota exceeded".into());
        }
        if f.size() > 65536 && f.compressed_size() < (f.size() / 200) {
            return Err("Potential ZIP bomb".into());
        }
    }
    fn read_entry(a: &mut ZipArchive<Cursor<&[u8]>>, name: &str)
        -> Result<Vec<u8>, String> {
        let mut entry = a.by_name(name).map_err(|_| "Required ZIP metadata missing")?;
        if entry.size() > MAX_META { return Err("ZIP metadata too large".into()); }
        let mut data = Vec::new();
        entry.read_to_end(&mut data).map_err(|_| "Cannot read ZIP metadata")?;
        if data.len() as u64 > MAX_META { return Err("ZIP metadata too large".into()); }
        Ok(data)
    }
    let ref_name = ["refmap.yaml","refmap.yml","refmap.json"]
        .into_iter().find(|name| names.contains(*name))
        .ok_or("Elyx/EAF requires refmap at ZIP root")?;
    let ref_raw = read_entry(&mut archive, ref_name)?;
    let main = structured_meta(&ref_raw, ref_name, "main")
        .unwrap_or("main.py".to_string());
    let meta_name = structured_meta(&ref_raw, ref_name, "metainfo")
        .or_else(|| ["metainfo.yaml","metainfo.yml","metainfo.json"]
            .into_iter().find(|name| names.contains(*name)).map(str::to_string))
        .ok_or("Elyx/EAF metainfo file missing")?;
    // No path resolution or extraction: we only require declared entrypoints
    // to exist as ordinary members of the vetted ZIP central directory.
    if !names.contains(&main.to_ascii_lowercase()) ||
        !main.ends_with(".py") || !names.contains(&meta_name.to_ascii_lowercase()) {
        return Err("Elyx/EAF declared entrypoints are not present".into());
    }
    let metadata = read_entry(&mut archive, &meta_name)?;
    let id = structured_meta(&metadata, &meta_name, "id")
        .ok_or("Missing literal Elyx/EAF plugin id")?;
    let title = structured_meta(&metadata, &meta_name, "name")
        .unwrap_or_else(|| id.clone());
    let version = structured_meta(&metadata, &meta_name, "version")
        .unwrap_or("1.0".to_string());
    if !safe_id(&id) || !safe_title(&title, 96) || !safe_title(&version, 32) {
        return Err("Invalid Elyx/EAF metadata".into());
    }
    let _ = format;
    Ok((id, title, version))
}

fn inspect(name: &str, bytes: &[u8]) -> Result<Report, String> {
    let format = recognized(name).ok_or("Select .plugin, .elyx or .eaf package")?;
    if bytes.is_empty() || bytes.len() > MAX_PACKAGE {
        return Err("Foreign plugin size must be 1 byte to 8 MiB".into());
    }
    let (id, title, version) = if format == "plugin" {
        if bytes.len() > 512 * 1024 { return Err("Python plugin too large".into()); }
        let raw = std::str::from_utf8(bytes).map_err(|_| "Python source is not UTF-8")?;
        if raw.contains('\0') || !raw.contains("BasePlugin") {
            return Err("Not a recognized exDesktop Python plugin".into());
        }
        let id = python_meta(raw, "__id__").ok_or("Python plugin requires literal __id__")?;
        let title = python_meta(raw, "__name__").unwrap_or_else(|| id.clone());
        let version = python_meta(raw, "__version__").unwrap_or("1.0".to_string());
        if !safe_id(&id) || !safe_title(&title, 96) || !safe_title(&version, 32) {
            return Err("Unsafe Python plugin metadata".into());
        }
        (id, title, version)
    } else { inspected_archive(bytes, format)? };
    Ok(Report {
        id, name:title, version, format:format.into(),
        sha256:format!("{:x}", Sha256::digest(bytes)), bytes:bytes.len(),
        status:"quarantined".into(),execution_permitted:false,
    })
}

fn dir(root: &Path) -> Result<PathBuf, String> {
    let parent=root.join("extensions");
    let path=parent.join("foreign-quarantine");
    for d in [&parent,&path] {
        match fs::symlink_metadata(d) {
            Ok(info) if !info.file_type().is_dir() || info.file_type().is_symlink() =>
                return Err("Plugin quarantine directory must be a real directory".into()),
            Ok(_) => {},
            Err(error) if error.kind()==std::io::ErrorKind::NotFound => {},
            Err(error) => return Err(error.to_string()),
        }
    }
    Ok(path)
}
fn safe_file(path: &Path) -> Result<bool, String> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.file_type().is_file() && meta.len() <= MAX_PACKAGE as u64 => Ok(true),
        Ok(_) => Err("Unsafe plugin file type or size".into()),
        Err(error) if error.kind()==std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error.to_string()),
    }
}
fn list(root: &Path) -> Result<Value, String> {
    let path = dir(root)?;
    if !path.exists() { return Ok(json!([])); }
    let mut output=Vec::new();
    for entry in fs::read_dir(&path).map_err(|e| e.to_string())? {
        let entry=entry.map_err(|e| e.to_string())?;
        let f=entry.path();
        if f.extension().and_then(|v| v.to_str())!=Some("json") { continue; }
        if !safe_file(&f)? { return Err("Unsafe plugin metadata".into()); }
        let name=f.file_stem().and_then(|v| v.to_str()).ok_or("Invalid package name")?;
        if name.len()!=64 || !name.bytes().all(|v| v.is_ascii_hexdigit()) {
            return Err("Invalid quarantine digest".into());
        }
        let report:Report=serde_json::from_slice(&fs::read(&f).map_err(|e| e.to_string())?)
            .map_err(|_| "Invalid quarantine manifest")?;
        if report.sha256!=name || report.status!="quarantined" || report.execution_permitted ||
            !safe_file(&path.join(format!("{name}.package")))? {
            return Err("Quarantine content mismatch".into());
        }
        output.push(serde_json::to_value(report).map_err(|e| e.to_string())?);
        if output.len()>MAX_INSTALLED {return Err("Too many quarantined packages".into());}
    }
    output.sort_by(|a,b| a["sha256"].as_str().cmp(&b["sha256"].as_str()));
    Ok(json!(output))
}
fn store(root: &Path, file: &Path) -> Result<Report, String> {
    if !safe_file(file)? { return Err("Selected plugin is not a regular file".into()); }
    let name=file.file_name().and_then(|v| v.to_str()).ok_or("Invalid file name")?;
    let size=fs::metadata(file).map_err(|e| e.to_string())?.len();
    if size==0 || size>MAX_PACKAGE as u64 {return Err("Package exceeds 8 MiB".into());}
    let bytes=fs::read(file).map_err(|e| e.to_string())?;
    let report=inspect(name,&bytes)?;
    if list(root)?.as_array().is_some_and(|items| items.len()>=MAX_INSTALLED) {
        return Err("Quarantine limited to 32 packages".into());
    }
    let directory=dir(root)?;
    fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    let pkg=directory.join(format!("{}.package", report.sha256));
    let meta=directory.join(format!("{}.json",report.sha256));
    if safe_file(&pkg)? || safe_file(&meta)? {
        return Err("Package with identical SHA256 already imported".into());
    }
    let write_new=|p:&Path, data:&[u8]|->Result<(),String> {
        let mut o=OpenOptions::new();
        o.write(true).create_new(true);
        #[cfg(unix)]
        o.mode(0o600);
        let mut f=o.open(p).map_err(|e| e.to_string())?;
        if let Err(e)=f.write_all(data).and_then(|_| f.sync_all()) {
            let _=fs::remove_file(p);
            return Err(e.to_string());
        }
        Ok(())
    };
    write_new(&pkg,&bytes)?;
    if let Err(err)=write_new(&meta,&serde_json::to_vec(&report).map_err(|e| e.to_string())?) {
        let _=fs::remove_file(pkg);
        return Err(err);
    }
    Ok(report)
}
fn remove(root:&Path, sha:&str)->Result<(),String>{
    if sha.len()!=64 || !sha.bytes().all(|c| c.is_ascii_hexdigit()){
        return Err("Invalid plugin SHA256 identifier".into());
    }
    let directory=dir(root)?;
    let meta=directory.join(format!("{sha}.json"));
    let pkg=directory.join(format!("{sha}.package"));
    if !safe_file(&meta)? || !safe_file(&pkg)? {
        return Err("Package missing or unsafe".into());
    }
    fs::remove_file(&pkg).map_err(|e| e.to_string())?;
    fs::remove_file(&meta).map_err(|e| e.to_string())?;
    Ok(())
}
#[tauri::command]
pub fn telegram_foreign_plugin_list(state: State<'_,ProfileStore>)->Result<Value,String>{
    state.ensure_current()?;
    list(&state.active_directory()?)
}
#[tauri::command]
pub fn telegram_foreign_plugin_remove(state:State<'_,ProfileStore>,sha256:String)->Result<Value,String>{
    state.ensure_current()?;
    let root=state.active_directory()?;
    remove(&root,&sha256)?;
    list(&root)
}
#[tauri::command]
pub fn telegram_foreign_plugin_import(app:AppHandle,state:State<'_,ProfileStore>)->Result<(),String>{
    state.ensure_current()?;
    let root=state.active_directory()?;
    let app_data=app.path_resolver().app_data_dir().ok_or("No app data directory")?;
    let launched=state.launched_id().to_owned();
    let event_app=app.clone();
    tauri::api::dialog::FileDialogBuilder::new()
        .set_title("Импорт на .plugin / .elyx / .eaf (само карантина, без изпълнение)")
        .add_filter("exDesktop плъгини",&["plugin","elyx","eaf","zip"])
        .pick_file(move |selected| {
            if let Some(selected)=selected {
                let result=profiles::ensure_active(&app_data,&launched)
                    .and_then(|_|store(&root,&selected));
                let event=match result {
                    Ok(report)=>json!({"ok":true,"report":report}),
                    Err(error)=>json!({"ok":false,"error":error})
                };
                let _=event_app.emit_all("telegram:foreign-plugin",event);
            }
        });
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write as _;

    fn sample_plugin() -> Vec<u8> {
        b"__id__ = 'sample_check'\n__name__ = 'Read-only sample'\n__version__ = '1.0'\nfrom base_plugin import BasePlugin\nclass Sample(BasePlugin): pass\n".to_vec()
    }
    #[test]
    fn recognizes_python_and_refuses_scripts_and_unknown_types() {
        let v=inspect("a.PLUGIN",&sample_plugin()).unwrap();
        assert_eq!(v.id,"sample_check");
        assert_eq!(v.format,"plugin");
        assert_eq!(v.status,"quarantined");
        assert!(!v.execution_permitted);
        assert!(inspect("a.exe",&sample_plugin()).is_err());
        assert!(inspect("a.plugin",b"__id__ = get_secret()\nBasePlugin").is_err());
        assert!(inspect("a.elyx",&sample_plugin()).is_err());
        assert!(inspect("a.plugin",b"__id__ = 'bad'\0\nBasePlugin").is_err());
    }
    fn zip_fixture() -> Vec<u8> {
        let cur=Cursor::new(Vec::new());
        let mut zip=zip::ZipWriter::new(cur);
        let opts=zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Stored);
        zip.start_file("refmap.yaml",opts).unwrap();
        zip.write_all(b"main: main.py\nmetainfo: metainfo.yaml\n").unwrap();
        zip.start_file("metainfo.yaml",opts).unwrap();
        zip.write_all(b"id: portable_example\nname: Portable test\nversion: '1.0'\n").unwrap();
        zip.start_file("main.py",opts).unwrap();
        zip.write_all(b"print('not executed')").unwrap();
        zip.finish().unwrap().into_inner()
    }
    #[test]
    fn inspects_real_elyx_eaf_zip_without_execution() {
        let raw=zip_fixture();
        for ext in [".elyx",".eaf",".elyx.zip",".eaf.zip"] {
            let r=inspect(&format!("test{ext}"),&raw).unwrap();
            assert_eq!(r.id,"portable_example");
            assert_eq!(r.name,"Portable test");
            assert!(!r.execution_permitted);
        }
    }
    #[test]
    fn isolated_storage_is_inert_and_can_be_deleted() {
        let root=std::env::temp_dir().join(format!("dyrak-foreign-{}-{}",
            std::process::id(),std::time::SystemTime::now().duration_since(
                std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&root).unwrap();
        let incoming=root.join("sample.plugin");
        fs::write(&incoming,sample_plugin()).unwrap();
        let a=root.join("account-a");
        let b=root.join("account-b");
        let r=store(&a,&incoming).unwrap();
        assert_eq!(list(&a).unwrap().as_array().unwrap().len(),1);
        assert_eq!(list(&b).unwrap().as_array().unwrap().len(),0);
        assert!(store(&a,&incoming).is_err());
        assert!(remove(&a,"../escape").is_err());
        remove(&a,&r.sha256).unwrap();
        assert_eq!(list(&a).unwrap().as_array().unwrap().len(),0);
        fs::remove_dir_all(root).unwrap();
    }
}
