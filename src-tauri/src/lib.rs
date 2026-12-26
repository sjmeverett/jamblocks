use std::path::Path;
use std::sync::Mutex;

// Reading and writing files for the webview, which normally has no file
// access. Limited to song and library files (.jamblocks and .json); the
// paths come from the open and save dialogs
fn check_extension(path: &str) -> Result<(), String> {
    match Path::new(path).extension().and_then(|e| e.to_str()) {
        Some("jamblocks" | "json") => Ok(()),
        _ => Err(format!(
            "jamblocks only reads and writes .jamblocks and .json files, not {path}"
        )),
    }
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    check_extension(&path)?;
    std::fs::read_to_string(&path).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    check_extension(&path)?;
    std::fs::write(&path, contents).map_err(|e| e.to_string())
}

// Writing exported audio. The bytes arrive raw rather than as JSON, which
// would be far too slow for a song's worth of samples, so the path comes in
// a header, percent-encoded. Only .wav files
#[tauri::command]
fn write_binary_file(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let encoded = request
        .headers()
        .get("path")
        .and_then(|v| v.to_str().ok())
        .ok_or("no path given")?;
    let path = percent_decode(encoded)?;
    match Path::new(&path).extension().and_then(|e| e.to_str()) {
        Some("wav") => {}
        _ => return Err(format!("jamblocks only exports .wav files, not {path}")),
    }
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected the file's bytes".into());
    };
    std::fs::write(&path, bytes).map_err(|e| e.to_string())
}

// undoes encodeURIComponent
fn percent_decode(s: &str) -> Result<String, String> {
    let mut out = Vec::with_capacity(s.len());
    let mut bytes = s.bytes();
    while let Some(b) = bytes.next() {
        if b == b'%' {
            let hex = [bytes.next(), bytes.next()];
            let [Some(hi), Some(lo)] = hex else {
                return Err("badly encoded path".into());
            };
            let digit = |c: u8| (c as char).to_digit(16).ok_or("badly encoded path");
            out.push((digit(hi)? * 16 + digit(lo)?) as u8);
        } else {
            out.push(b);
        }
    }
    String::from_utf8(out).map_err(|_| "badly encoded path".into())
}

// A song double-clicked in Finder (or dropped on the Dock icon), waiting for
// the webview to pick it up. When that's what launched the app, it arrives
// before the page has loaded, so it's kept here rather than sent in an event
#[derive(Default)]
struct FileToOpen(Mutex<Option<String>>);

#[tauri::command]
fn take_file_to_open(file: tauri::State<'_, FileToOpen>) -> Option<String> {
    file.0.lock().unwrap().take()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(FileToOpen::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            read_text_file,
            write_text_file,
            write_binary_file,
            take_file_to_open
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _event {
                use tauri::{Emitter, Manager};
                // only one song is open at a time, so the last one wins
                let path = urls
                    .iter()
                    .filter_map(|u| u.to_file_path().ok())
                    .next_back();
                if let Some(path) = path {
                    let path = path.to_string_lossy().into_owned();
                    *_app.state::<FileToOpen>().0.lock().unwrap() = Some(path);
                    // tells a page that's already loaded to come and get it
                    let _ = _app.emit("file-to-open", ());
                }
            }
        });
}
