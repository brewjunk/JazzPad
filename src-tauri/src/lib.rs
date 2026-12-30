pub mod files;

use files::{FileError, FileErrorKind};
use percent_encoding::percent_decode_str;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::ipc::{InvokeBody, Request, Response};

/// Carries what belongs to a file but is not its text, so that the text itself can travel as raw
/// bytes. `src/lib/tauriIpc.ts` is the other side of both commands.
const FILE_HEADER: &str = "x-jazzpad-file";

#[derive(Serialize)]
struct OpenedHeader {
    bom: bool,
}

#[derive(Deserialize)]
struct SaveHeader {
    path: PathBuf,
    bom: bool,
}

/// Runs file work away from the UI thread, so that a slow disk never freezes the window.
async fn run_blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, FileError> + Send + 'static,
) -> Result<T, FileError> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| internal_error(error.to_string()))?
}

fn internal_error(message: impl Into<String>) -> FileError {
    FileError {
        kind: FileErrorKind::Other,
        message: message.into(),
    }
}

/// Answers with the length of the header (u32, little endian), the header as JSON, and the text.
#[tauri::command]
async fn open_file(path: PathBuf) -> Result<Response, FileError> {
    let frame = run_blocking(move || {
        let opened = files::open_file(&path)?;
        let header = serde_json::to_vec(&OpenedHeader { bom: opened.bom })
            .map_err(|error| internal_error(error.to_string()))?;
        let mut frame = Vec::with_capacity(4 + header.len() + opened.text.len());
        frame.extend_from_slice(&(header.len() as u32).to_le_bytes());
        frame.extend_from_slice(&header);
        frame.extend_from_slice(&opened.text);
        Ok(frame)
    })
    .await?;
    Ok(Response::new(frame))
}

/// Takes the text as the raw body, and the rest as percent-encoded JSON in a request header.
#[tauri::command]
async fn save_file(request: Request<'_>) -> Result<(), FileError> {
    let InvokeBody::Raw(text) = request.body() else {
        return Err(internal_error("The text did not arrive as raw bytes."));
    };
    let text = text.clone();
    let header = request
        .headers()
        .get(FILE_HEADER)
        .ok_or_else(|| internal_error("The file name did not arrive."))?;
    let json: Vec<u8> = percent_decode_str(header.to_str().unwrap_or_default()).collect();
    let header: SaveHeader =
        serde_json::from_slice(&json).map_err(|error| internal_error(error.to_string()))?;
    run_blocking(move || files::save_file(&header.path, &text, header.bom)).await
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![open_file, save_file])
        .run(tauri::generate_context!())
        .expect("JazzPad could not start");
}
