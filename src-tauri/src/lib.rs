use std::path::Path;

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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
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
        .invoke_handler(tauri::generate_handler![read_text_file, write_text_file])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
