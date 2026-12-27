#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use plan_flow_core::{Document, HistoryEntry, Store, default_path};
use std::sync::Mutex;
use tauri::State;

struct Database(Mutex<Result<Store, String>>);

fn with_db<T>(
    state: &Database,
    run: impl FnOnce(&mut Store) -> Result<T, plan_flow_core::Error>,
) -> Result<T, String> {
    let mut store = state.0.lock().map_err(|_| "Base indisponible")?;
    run(store.as_mut().map_err(|error| error.clone())?).map_err(|error| error.to_string())
}

#[tauri::command]
fn list(state: State<'_, Database>) -> Result<Vec<Document>, String> {
    with_db(&state, |store| store.list())
}

#[tauri::command]
fn save(state: State<'_, Database>, doc: Document) -> Result<Document, String> {
    with_db(&state, |store| store.save(doc, "Bureau"))
}

#[tauri::command]
fn delete(state: State<'_, Database>, id: String, rev: u64) -> Result<(), String> {
    with_db(&state, |store| store.delete(&id, rev, "Bureau"))
}

#[tauri::command]
fn history(state: State<'_, Database>, id: String) -> Result<Vec<HistoryEntry>, String> {
    with_db(&state, |store| store.history(&id))
}

#[tauri::command]
fn paths() -> Result<(String, String), String> {
    let db = default_path().map_err(|e| e.to_string())?;
    let cli = std::env::current_exe()
        .map_err(|e| e.to_string())?
        .with_file_name(format!("plan-flow-cli{}", std::env::consts::EXE_SUFFIX));
    Ok((db.display().to_string(), cli.display().to_string()))
}

#[tauri::command]
async fn pick_files(kind: String, multiple: bool) -> Vec<String> {
    let dialog = rfd::AsyncFileDialog::new().set_title("Choisir les fichiers de la publication");
    let dialog = match kind.as_str() {
        "image" => dialog.add_filter(
            "Illustrations",
            &[
                "png", "jpg", "jpeg", "webp", "gif", "avif", "bmp", "tiff", "tif", "heic", "svg",
            ],
        ),
        "video" => dialog.add_filter(
            "Vidéos",
            &[
                "mp4", "m4v", "mov", "webm", "mkv", "avi", "wmv", "flv", "mpg", "mpeg",
            ],
        ),
        _ => dialog,
    };
    let files = if multiple {
        dialog.pick_files().await.unwrap_or_default()
    } else {
        dialog.pick_file().await.into_iter().collect()
    };
    files
        .into_iter()
        .map(|file| file.path().display().to_string())
        .collect()
}

fn main() {
    let store = default_path()
        .and_then(|path| Store::open(&path))
        .map_err(|e| e.to_string());
    tauri::Builder::default()
        .manage(Database(Mutex::new(store)))
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            list, save, delete, history, paths, pick_files
        ])
        .run(tauri::generate_context!())
        .expect("Impossible de démarrer Plan Flow");
}
