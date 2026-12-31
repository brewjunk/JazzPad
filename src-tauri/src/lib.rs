pub mod defaults;
pub mod encoding;
pub mod files;
pub mod launch;
pub mod outside;
pub mod recovery;
pub mod settings;
pub mod syntax;
pub mod transfer;
pub mod version;

use defaults::Defaults;
use files::{FileError, SaveOutcome};
use launch::{create_new_file, files_in, new_file_in, undoes_default, WaitingFiles};
use outside::WebPage;
use recovery::{Copies, CopyHeader, PartHeader, PART_HEADER};
use settings::{Remembered, Settings, Tabs, Theme};
use serde::Deserialize;
use std::path::{Path, PathBuf};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Emitter, Manager, State};
use syntax::{Problem, Tool};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use transfer::{opened_frame, SaveHeader, FILE_HEADER};
use version::{Check, Version};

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
    let frame = run_blocking(move || opened_frame(&files::open_file(&path)?)).await?;
    Ok(Response::new(frame))
}

#[tauri::command]
async fn save_file(request: Request<'_>) -> Result<SaveOutcome, FileError> {
    let InvokeBody::Raw(text) = request.body() else {
        return Err("The text did not arrive as raw bytes.".into());
    };
    let text = String::from_utf8(text.clone()).map_err(|error| FileError(error.to_string()))?;
    let header = request
        .headers()
        .get(FILE_HEADER)
        .ok_or("The file name did not arrive.")?;
    let SaveHeader { path, format, seen } = SaveHeader::parse(header.as_bytes())?;
    run_blocking(move || files::save_file(&path, &text, format, seen.as_ref())).await
}

#[tauri::command]
async fn remove_empty_file(path: PathBuf) -> Result<(), FileError> {
    run_blocking(move || files::remove_empty_file(&path)).await
}

/// A file as the window last saw it.
#[derive(Deserialize)]
struct SeenFile {
    path: PathBuf,
    version: Version,
}

/// One answer for each file, in the same order.
#[tauri::command]
async fn check_files(files: Vec<SeenFile>) -> Result<Vec<Check>, FileError> {
    run_blocking(move || {
        Ok(files.iter().map(|file| version::check(&file.path, &file.version)).collect())
    })
    .await
}

#[tauri::command]
async fn identify_file(path: PathBuf) -> Result<String, FileError> {
    run_blocking(move || Ok(files::identify(&path))).await
}

/// Changes the theme of the window and everything in it, and remembers it.
#[tauri::command]
async fn set_theme(app: AppHandle, theme: Theme) -> Result<(), FileError> {
    show_theme(&app, Some(theme));
    let folder = data_folder(&app)?;
    run_blocking(move || Settings { theme: Some(theme) }.save(&folder)).await
}

/// The web view reports this theme to the page as the one Windows uses.
fn show_theme(app: &AppHandle, theme: Option<Theme>) {
    app.set_theme(theme.map(|theme| match theme {
        Theme::Light => tauri::Theme::Light,
        Theme::Dark => tauri::Theme::Dark,
    }));
}

fn data_folder(app: &AppHandle) -> Result<PathBuf, FileError> {
    app.path()
        .app_local_data_dir()
        .map_err(|error| FileError(error.to_string()))
}

#[tauri::command]
async fn last_tabs(app: AppHandle) -> Result<Tabs, FileError> {
    let folder = data_folder(&app)?;
    run_blocking(move || Ok(Tabs::load(&folder))).await
}

#[tauri::command]
async fn remember_tabs(app: AppHandle, tabs: Tabs) -> Result<(), FileError> {
    let folder = data_folder(&app)?;
    run_blocking(move || tabs.save(&folder)).await
}

/// The body is a part of the text.
#[tauri::command]
async fn append_copy(app: AppHandle, request: Request<'_>) -> Result<(), FileError> {
    let InvokeBody::Raw(text) = request.body() else {
        return Err("The text did not arrive as raw bytes.".into());
    };
    let header = request.headers().get(PART_HEADER).ok_or("The name of the copy did not arrive.")?;
    let part: PartHeader =
        serde_json::from_slice(header.as_bytes()).map_err(|error| FileError(error.to_string()))?;
    let (folder, text) = (data_folder(&app)?, text.clone());
    run_blocking(move || recovery::append(&folder, &part, &text)).await
}

#[tauri::command]
async fn finish_copy(app: AppHandle, header: CopyHeader) -> Result<(), FileError> {
    let folder = data_folder(&app)?;
    run_blocking(move || recovery::finish(&folder, &header)).await
}

#[tauri::command]
async fn last_copies(app: AppHandle) -> Result<Copies, FileError> {
    let folder = data_folder(&app)?;
    run_blocking(move || Ok(recovery::list(&folder))).await
}

#[tauri::command]
async fn load_copy(app: AppHandle, id: String) -> Result<Response, FileError> {
    let folder = data_folder(&app)?;
    run_blocking(move || recovery::load(&folder, &id)).await.map(Response::new)
}

#[tauri::command]
async fn discard_copies(app: AppHandle, ids: Vec<String>) -> Result<(), FileError> {
    let folder = data_folder(&app)?;
    run_blocking(move || recovery::discard(&folder, &ids)).await
}

#[tauri::command]
async fn make_default() -> Result<Defaults, FileError> {
    run_blocking(defaults::make_default).await
}

#[tauri::command]
async fn open_default_apps() -> Result<(), FileError> {
    run_blocking(outside::open_default_apps).await
}

#[tauri::command]
async fn open_web_page(page: WebPage) -> Result<(), FileError> {
    run_blocking(move || outside::open_web_page(page)).await
}

/// Nothing if that program cannot tell.
#[tauri::command]
async fn check_syntax(tool: Tool, text: String) -> Result<Option<Vec<Problem>>, FileError> {
    run_blocking(move || Ok(syntax::check(tool, &text))).await
}

/// The files that arrived since the window last asked.
#[tauri::command]
fn take_waiting_files(waiting: State<WaitingFiles>) -> Vec<PathBuf> {
    waiting.take()
}

/// Lets the window know which files a launch asks for, and creates the new one if it asks for that.
fn take_files(app: &AppHandle, args: &[String], folder: &Path) {
    let files = match new_file_in(args) {
        None => files_in(args, folder),
        Some(suggested) => match create_new_file(suggested) {
            Ok(file) => vec![file],
            Err(error) => {
                app.dialog()
                    .message(format!("The new file could not be created here. {error}"))
                    .title("JazzPad")
                    .kind(MessageDialogKind::Error)
                    .show(|_| {});
                return;
            }
        },
    };
    app.state::<WaitingFiles>().add(files);
}

/// Another JazzPad was started. It hands over its files and stops.
fn receive_launch(app: &AppHandle, args: &[String], folder: &Path) {
    take_files(app, args, folder);
    // The window may still be loading. Then it asks for the files when it is ready.
    let _ = app.emit("files-waiting", ());
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

pub fn run() {
    let args: Vec<String> = std::env::args_os()
        .map(|arg| arg.to_string_lossy().into_owned())
        .collect();
    if undoes_default(&args) {
        // Uninstalling goes on in any case, and there is no window to show an error in.
        let _ = defaults::undo_default();
        return;
    }

    tauri::Builder::default()
        // Must be the first plugin, so that a second JazzPad stops before it does anything.
        .plugin(tauri_plugin_single_instance::init(|app, args, folder| {
            receive_launch(app, &args, Path::new(&folder));
        }))
        .manage(WaitingFiles::default())
        .plugin(tauri_plugin_dialog::init())
        .setup(move |app| {
            // Only here is it certain that no other JazzPad is running, which would do this instead.
            take_files(app.handle(), &args, &std::env::current_dir().unwrap_or_default());
            if let Ok(folder) = data_folder(app.handle()) {
                show_theme(app.handle(), Settings::load(&folder).theme);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            open_file,
            save_file,
            remove_empty_file,
            check_files,
            identify_file,
            set_theme,
            last_tabs,
            remember_tabs,
            take_waiting_files,
            append_copy,
            finish_copy,
            last_copies,
            load_copy,
            discard_copies,
            make_default,
            open_default_apps,
            open_web_page,
            check_syntax
        ])
        .run(tauri::generate_context!())
        .expect("JazzPad could not start");
}
