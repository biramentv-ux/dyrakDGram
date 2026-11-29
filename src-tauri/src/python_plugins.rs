//! Opt-in, desktop-only Python-syntax text transforms.
//! The untrusted .py file is parsed as data by a tiny AST interpreter;
//! no import, eval, exec, arbitrary filesystem/network, Telegram action,
//! third-party dependency, or native Python plugin hook is exposed.
//! The trusted subprocess is not an OS-grade sandbox. See docs/PYTHON_PLUGINS.md.
use crate::profiles::{self, ProfileStore};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs::{self, OpenOptions};
use std::io::Write;
#[cfg(unix)]
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, State};

const MAX_SOURCE: usize = 16 * 1024;
const MAX_INSTALLED: usize = 32;
const MAX_INPUT_BYTES: usize = 4 * 1024;
const MAX_OUTPUT_BYTES: usize = 20 * 1024;
const WORKER_TIMEOUT: Duration = Duration::from_millis(2500);
const WORKER: &str = include_str!("../../scripts/python_plugin_worker.py");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Plugin {
    schema_version: u32,
    id: String,
    name: String,
    version: String,
    sha256: String,
    bytes: usize,
}

fn identifier(id: &str) -> bool {
    (3..=64).contains(&id.len())
        && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        && id.as_bytes().first().is_some_and(u8::is_ascii_lowercase)
        && !id.ends_with('-') && !id.contains("--")
}
fn digest(id: &str) -> bool {
    id.len() == 64 && id.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}
fn label(text: &str, max: usize) -> bool {
    !text.trim().is_empty() && text.chars().count() <= max
        && !text.chars().any(|ch| ch.is_control())
}
fn header(source: &str, sha256: String) -> Result<Plugin, String> {
    let mut id: Option<&str> = None;
    let mut name: Option<&str> = None;
    let mut version: Option<&str> = None;
    for line in source.lines().take(8) {
        if let Some(value) = line.strip_prefix("# dyrak-id: ") {
            if id.replace(value.trim()).is_some() { return Err("Duplicate Python plugin ID".into()); }
        } else if let Some(value) = line.strip_prefix("# dyrak-name: ") {
            if name.replace(value.trim()).is_some() { return Err("Duplicate Python plugin name".into()); }
        } else if let Some(value) = line.strip_prefix("# dyrak-version: ") {
            if version.replace(value.trim()).is_some() { return Err("Duplicate Python plugin version".into()); }
        }
    }
    let id = id.ok_or("Missing # dyrak-id header")?;
    let name = name.ok_or("Missing # dyrak-name header")?;
    let version = version.ok_or("Missing # dyrak-version header")?;
    if !identifier(id) || !label(name, 64) || !label(version, 32) {
        return Err("Invalid Python plugin metadata".into());
    }
    Ok(Plugin { schema_version: 1, id:id.into(), name:name.into(),
        version:version.into(), sha256, bytes:source.len() })
}
fn safe_dir(root: &Path, create: bool) -> Result<PathBuf, String> {
    let extensions = root.join("extensions");
    let directory = extensions.join("python-text");
    for path in [&extensions, &directory] {
        match fs::symlink_metadata(path) {
            Ok(meta) if !meta.file_type().is_dir() || meta.file_type().is_symlink() =>
                return Err("Plugin directory is not a real directory".into()),
            Ok(_) => {},
            Err(e) if e.kind()==std::io::ErrorKind::NotFound => {},
            Err(e) => return Err(e.to_string())
        }
    }
    if create {
        fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
        for path in [&extensions, &directory] {
            let meta=fs::symlink_metadata(path).map_err(|e| e.to_string())?;
            if !meta.file_type().is_dir() || meta.file_type().is_symlink() {
                return Err("Unsafe Python plugin directory".into());
            }
        }
    }
    Ok(directory)
}
fn regular(path: &Path, max: u64) -> Result<bool, String> {
    match fs::symlink_metadata(path) {
        Ok(info) if info.file_type().is_file() && info.len() <= max => Ok(true),
        Ok(_) => Err("Plugin path is unsafe or oversized".into()),
        Err(e) if e.kind()==std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e.to_string())
    }
}
fn write_new(path: &Path, data: &[u8]) -> Result<(), String> {
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    options.mode(0o600);
    let mut file=options.open(path).map_err(|e|e.to_string())?;
    if let Err(e)=file.write_all(data).and_then(|_|file.sync_all()) {
        let _=fs::remove_file(path);
        return Err(e.to_string());
    }
    Ok(())
}
fn python_binary() -> &'static str {
    if cfg!(windows) { "python" } else { "python3" }
}
fn worker(source: &str, text: &str, mode: &str) -> Result<Value, String> {
    if source.len()>MAX_SOURCE || text.len()>MAX_INPUT_BYTES ||
       !["validate","run"].contains(&mode) {
        return Err("Python worker input is too large".into());
    }
    let request=serde_json::to_vec(&json!({"mode":mode,"source":source,"text":text}))
        .map_err(|_|"Cannot encode Python plugin request")?;
    if request.len() > 24*1024 { return Err("Python worker request exceeds quota".into()); }
    let mut process=Command::new(python_binary())
        .args(["-I","-S","-B","-c", WORKER])
        .env_remove("PYTHONPATH").env_remove("PYTHONSTARTUP")
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null())
        .spawn().map_err(|_|"Python 3 is required for local text plugins")?;
    if let Some(mut stdin)=process.stdin.take() {
        if stdin.write_all(&request).is_err() {
            let _=process.kill();let _=process.wait();
            return Err("Cannot send data to restricted Python worker".into());
        }
    }
    let started=Instant::now();
    loop {
        match process.try_wait() {
            Ok(Some(status)) => {
                let output=process.wait_with_output().map_err(|_|"Python worker did not finish")?;
                if !status.success() || output.stdout.len()>MAX_OUTPUT_BYTES {
                    return Err("Python worker refused request".into());
                }
                let response:Value=serde_json::from_slice(&output.stdout)
                    .map_err(|_|"Invalid Python worker response")?;
                if response["ok"]!=true { return Err(format!("Python plugin rejected: {}",
                    response["error"].as_str().unwrap_or("unsupported code"))); }
                return Ok(response);
            },
            Ok(None) if started.elapsed()<WORKER_TIMEOUT => {
                thread::sleep(Duration::from_millis(10));
            },
            Ok(None) => {
                let _=process.kill();let _=process.wait();
                return Err("Python plugin time limit exceeded".into());
            },
            Err(_) => {
                let _=process.kill();let _=process.wait();
                return Err("Python worker failed".into());
            }
        }
    }
}
fn list(root:&Path)->Result<Value,String> {
    let directory=safe_dir(root,false)?;
    if !directory.exists() {return Ok(json!([]));}
    let mut result=Vec::new();
    for entry in fs::read_dir(&directory).map_err(|e|e.to_string())? {
        let file=entry.map_err(|e|e.to_string())?.path();
        if file.extension().and_then(|v|v.to_str()) != Some("json") {continue;}
        if !regular(&file, 4096)? {return Err("Unsafe Python plugin metadata".into());}
        let sha=file.file_stem().and_then(|v|v.to_str()).ok_or("Invalid plugin file name")?;
        if !digest(sha) {return Err("Invalid Python plugin hash".into());}
        let item:Plugin=serde_json::from_slice(&fs::read(&file).map_err(|e|e.to_string())?)
            .map_err(|_|"Invalid Python plugin metadata")?;
        let source=directory.join(format!("{sha}.py"));
        if item.schema_version!=1 || item.sha256!=sha || !identifier(&item.id) ||
            !label(&item.name,64) || !label(&item.version,32) ||
            item.bytes==0 || item.bytes>MAX_SOURCE || !regular(&source,MAX_SOURCE as u64)? {
            return Err("Python plugin metadata mismatch".into());
        }
        let bytes=fs::read(&source).map_err(|e|e.to_string())?;
        if bytes.len()!=item.bytes || format!("{:x}",Sha256::digest(&bytes))!=sha {
            return Err("Python plugin integrity check failed".into());
        }
        let granted=directory.join(format!("{sha}.grant"));
        let enabled=if regular(&granted,128)? {
            fs::read(&granted).map_err(|e|e.to_string())? == format!("{sha}\n").as_bytes()
        }else{false};
        result.push(json!({"id":item.id,"name":item.name,"version":item.version,
            "sha256":sha,"bytes":item.bytes,"enabled":enabled,
            "capability":"text.transform_local","runtime":"restricted_python_ast"}));
        if result.len()>MAX_INSTALLED {return Err("Python plugin count exceeds 32".into());}
    }
    result.sort_by(|a,b|a["id"].as_str().cmp(&b["id"].as_str()));
    Ok(json!(result))
}
fn locate(root:&Path,sha:&str)->Result<(PathBuf,Plugin),String> {
    if !digest(sha) {return Err("Invalid plugin hash".into());}
    let directory=safe_dir(root,false)?;
    let meta=directory.join(format!("{sha}.json"));
    let src=directory.join(format!("{sha}.py"));
    if !regular(&meta,4096)? || !regular(&src,MAX_SOURCE as u64)? {
        return Err("Unknown or unsafe Python plugin".into());
    }
    let plugin:Plugin=serde_json::from_slice(&fs::read(meta).map_err(|e|e.to_string())?)
        .map_err(|_|"Invalid Python plugin metadata")?;
    let bytes=fs::read(&src).map_err(|e|e.to_string())?;
    if plugin.schema_version!=1 || plugin.sha256!=sha || bytes.len()!=plugin.bytes ||
        format!("{:x}",Sha256::digest(&bytes))!=sha {
        return Err("Python plugin source has changed".into());
    }
    Ok((directory,plugin))
}
fn store(root:&Path,file:&Path)->Result<Plugin,String>{
    if file.extension().and_then(|v|v.to_str())!=Some("py") ||
       !regular(file,MAX_SOURCE as u64)? {
        return Err("Select a regular UTF-8 .py file up to 16 KiB".into());
    }
    let bytes=fs::read(file).map_err(|e|e.to_string())?;
    if bytes.is_empty() || bytes.len()>MAX_SOURCE || bytes.contains(&0) {
        return Err("Invalid Python plugin source".into());
    }
    let source=std::str::from_utf8(&bytes).map_err(|_|"Python plugin is not UTF-8")?;
    let hash=format!("{:x}",Sha256::digest(&bytes));
    let plugin=header(source,hash.clone())?;
    let existing=list(root)?;
    let all=existing.as_array().ok_or("Invalid Python plugin registry")?;
    if all.len()>=MAX_INSTALLED ||
        all.iter().any(|p|p["id"]==plugin.id || p["sha256"]==hash) {
        return Err("Plugin already installed, or 32-plugin limit reached".into());
    }
    // Validation parses only AST, never executes the supplied source.
    worker(source,"","validate")?;
    let directory=safe_dir(root,true)?;
    let dst=directory.join(format!("{hash}.py"));
    let meta=directory.join(format!("{hash}.json"));
    if regular(&dst,MAX_SOURCE as u64)? || regular(&meta,4096)? {
        return Err("Duplicate Python plugin".into());
    }
    write_new(&dst,&bytes)?;
    let metadata=serde_json::to_vec(&plugin).map_err(|e|e.to_string())?;
    if let Err(e)=write_new(&meta,&metadata) {
        let _=fs::remove_file(&dst);
        return Err(e);
    }
    Ok(plugin)
}
fn grant(root:&Path,sha:&str,enabled:bool)->Result<Value,String> {
    let (directory,_)=locate(root,sha)?;
    let marker=directory.join(format!("{sha}.grant"));
    if enabled {
        if !regular(&marker,128)? {
            write_new(&marker,format!("{sha}\n").as_bytes())?;
        }
    }else if regular(&marker,128)? {
        fs::remove_file(marker).map_err(|e|e.to_string())?;
    }
    list(root)
}
fn remove(root:&Path,sha:&str)->Result<Value,String> {
    let (directory,_)=locate(root,sha)?;
    let marker=directory.join(format!("{sha}.grant"));
    if regular(&marker,128)? {fs::remove_file(&marker).map_err(|e|e.to_string())?;}
    for extension in ["py","json"] {
        fs::remove_file(directory.join(format!("{sha}.{extension}")))
            .map_err(|e|e.to_string())?;
    }
    list(root)
}
fn run(root:&Path,sha:&str,text:&str)->Result<Value,String> {
    if text.is_empty() || text.chars().count()>1024 || text.len()>MAX_INPUT_BYTES {
        return Err("Python plugin input must contain 1-1024 characters".into());
    }
    let (directory,_)=locate(root,sha)?;
    let marker=directory.join(format!("{sha}.grant"));
    if !regular(&marker,128)? || fs::read(marker).map_err(|e|e.to_string())?
        != format!("{sha}\n").as_bytes() {
        return Err("Python plugin permission is revoked".into());
    }
    let source=fs::read_to_string(directory.join(format!("{sha}.py")))
        .map_err(|e|e.to_string())?;
    let answer=worker(&source,text,"run")?;
    let output=answer["text"].as_str().ok_or("Missing Python transform result")?;
    if output.chars().count()>4096 || output.len()>16*1024 {
        return Err("Python plugin result exceeds text limit".into());
    }
    Ok(json!({"text":output,"sha256":sha}))
}
#[tauri::command]
pub fn telegram_python_plugin_list(state:State<'_,ProfileStore>)->Result<Value,String>{
    state.ensure_current()?;
    list(&state.active_directory()?)
}
#[tauri::command]
pub fn telegram_python_plugin_grant(state:State<'_,ProfileStore>,sha256:String,enabled:bool)
    ->Result<Value,String>{
    state.ensure_current()?;
    grant(&state.active_directory()?,&sha256,enabled)
}
#[tauri::command]
pub fn telegram_python_plugin_remove(state:State<'_,ProfileStore>,sha256:String)
    ->Result<Value,String>{
    state.ensure_current()?;
    remove(&state.active_directory()?,&sha256)
}
#[tauri::command]
pub fn telegram_python_plugin_run(state:State<'_,ProfileStore>,sha256:String,text:String)
    ->Result<Value,String>{
    state.ensure_current()?;
    run(&state.active_directory()?,&sha256,&text)
}
#[tauri::command]
pub fn telegram_python_plugin_import(app:AppHandle,state:State<'_,ProfileStore>)->Result<(),String>{
    state.ensure_current()?;
    let root=state.active_directory()?;
    let app_data=app.path_resolver().app_data_dir().ok_or("No app data directory")?;
    let launched=state.launched_id().to_owned();
    let event_app=app.clone();
    tauri::api::dialog::FileDialogBuilder::new()
        .set_title("Импорт на ограничен Python текстов плъгин (.py)")
        .add_filter("Python текстови плъгини",&["py"])
        .pick_file(move |selected|{
            if let Some(selected)=selected {
                let result=profiles::ensure_active(&app_data,&launched)
                    .and_then(|_|store(&root,&selected));
                let event=match result{
                    Ok(p)=>json!({"ok":true,"plugin":p}),
                    Err(error)=>json!({"ok":false,"error":error})
                };
                let _=event_app.emit_all("telegram:python-plugin",event);
            }
        });
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;

    fn sample()->String {
        "# dyrak-id: clean-text\n# dyrak-name: Clean Text\n# dyrak-version: 1.0\ndef transform(text):\n    return text.strip().replace('foo', 'bar')\n".into()
    }
    fn temporary()->PathBuf{
        let seed=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        std::env::temp_dir().join(format!("dyrak-python-{}-{seed}",std::process::id()))
    }
    #[test]
    fn restricted_python_worker_transforms_text_and_rejects_host_access() {
        let safe=sample();
        let info=header(&safe,format!("{:x}",Sha256::digest(safe.as_bytes()))).unwrap();
        assert_eq!(info.id,"clean-text");
        assert_eq!(worker(&safe," foo ","run").unwrap()["text"],"bar");
        for code in [
            "import os\ndef transform(text):\n    return text\n",
            "def transform(text):\n    return open('/etc/passwd').read()\n",
            "def transform(text):\n    return text.__class__.__name__\n",
            "def transform(text):\n    while True:\n        pass\n",
            "def transform(text):\n    return __import__('os').system(text)\n",
        ] {
            assert!(worker(code,"private text","validate").is_err());
        }
    }
    #[test]
    fn install_revocation_and_profile_scope_are_enforced() {
        let root=temporary();
        fs::create_dir_all(&root).unwrap();
        let input=root.join("custom.py");
        fs::write(&input,sample()).unwrap();
        let package=store(&root,&input).unwrap();
        assert!(run(&root,&package.sha256," foo ").is_err());
        grant(&root,&package.sha256,true).unwrap();
        assert_eq!(run(&root,&package.sha256," foo ").unwrap()["text"],"bar");
        assert!(run(&root,&package.sha256,&"x".repeat(1100)).is_err());
        let other=temporary();
        assert_eq!(list(&other).unwrap(),json!([]));
        grant(&root,&package.sha256,false).unwrap();
        assert!(run(&root,&package.sha256," foo ").is_err());
        remove(&root,&package.sha256).unwrap();
        assert_eq!(list(&root).unwrap(),json!([]));
        let _=fs::remove_dir_all(root);
    }
    #[test]
    fn rejects_unsafe_metadata_and_modified_sources() {
        assert!(!identifier("../escape"));
        assert!(!identifier("Bad_Plugin"));
        let root=temporary();
        fs::create_dir_all(&root).unwrap();
        let file=root.join("bad.py");
        fs::write(&file,"# dyrak-id: ../../../etc\n# dyrak-name: Bad\n# dyrak-version: 1\ndef transform(text):\n    return text\n").unwrap();
        assert!(store(&root,&file).is_err());
        fs::write(&file,sample()).unwrap();
        let plugin=store(&root,&file).unwrap();
        let dir=safe_dir(&root,false).unwrap();
        fs::write(dir.join(format!("{}.py",plugin.sha256)),"tampered").unwrap();
        assert!(run(&root,&plugin.sha256,"input").is_err());
        let _=fs::remove_dir_all(root);
    }
}
