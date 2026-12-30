pub mod files;
pub mod transfer;

use files::FileError;
use std::path::PathBuf;
use tauri::ipc::{InvokeBody, Request, Response};
use transfer::{opened_frame, SaveHeader, FILE_HEADER};

/// Runs file work away from the UI thread, so that a slow disk never freezes the window.
async fn run_blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, FileError> + Send + 'static,
) -> Result<T, FileError> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| FileError(error.to_string()))?
}

#[tauri::command]
async fn open_file(path: PathBuf) -> Result<Response, FileError> {
    let frame = run_blocking(move || Ok(opened_frame(&files::open_file(&path)?))).await?;
    Ok(Response::new(frame))
}

#[tauri::command]
async fn save_file(request: Request<'_>) -> Result<(), FileError> {
    let InvokeBody::Raw(text) = request.body() else {
        return Err("The text did not arrive as raw bytes.".into());
    };
    let text = text.clone();
    let header = request
        .headers()
        .get(FILE_HEADER)
        .ok_or("The file name did not arrive.")?;
    let SaveHeader { path, bom } = SaveHeader::parse(header.as_bytes())?;
    run_blocking(move || files::save_file(&path, &text, bom)).await
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![open_file, save_file])
        .run(tauri::generate_context!())
        .expect("JazzPad could not start");
}
