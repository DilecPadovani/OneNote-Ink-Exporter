#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod converter;
mod model;
mod onenote;

use model::{NoteNode, Source};

#[tauri::command]
fn platform() -> &'static str {
    std::env::consts::OS
}

// load the notebook hierarchy with level 4 (pages) from OneNote COM, parse it, and return it to the frontend
#[tauri::command]
async fn list_notebooks() -> Result<Vec<NoteNode>, String> {
    tauri::async_runtime::spawn_blocking(onenote::list_notebooks)
        .await
        .map_err(|e| format!("Notebook worker failed: {e}"))?
}

// Resolve metadata while adding a page to the queue. Conversion never calls COM.
#[tauri::command]
async fn resolve_page_guid(id: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || onenote::page_guid(&id))
        .await
        .map_err(|e| format!("Page metadata worker failed: {e}"))?
}

#[tauri::command]
async fn convert_item(source: Source, output: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || converter::convert(source, &output))
        .await
        .map_err(|e| format!("Conversion worker failed: {e}"))?
}

// used to open the output folder after conversion
#[tauri::command]
fn open_folder(path: String) -> Result<(), String> {
    let folder = std::path::Path::new(&path);
    if !folder.is_absolute() || !folder.is_dir() {
        return Err("Output folder does not exist.".into());
    }
    #[cfg(target_os = "windows")]
    let program = "explorer.exe";
    #[cfg(target_os = "macos")]
    let program = "open";
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let program = "xdg-open";
    std::process::Command::new(program)
        .arg(folder)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            platform,
            list_notebooks,
            resolve_page_guid,
            convert_item,
            open_folder
        ])
        .run(tauri::generate_context!())
        .expect("Failed to start NoteExport");
}
