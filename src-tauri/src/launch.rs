//! Files that arrive from outside: from Explorer or the command line, at the start or later.

use std::fs::File;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

/// The files a launch asks for. The first argument is JazzPad itself.
pub fn files_in(args: &[String], folder: &Path) -> Vec<PathBuf> {
    args.iter()
        .skip(1)
        .filter(|arg| !arg.is_empty())
        // An absolute path stays as it is.
        .map(|arg| folder.join(arg))
        .collect()
}

/// What Explorer puts before the path of a file to create, for "JazzPad file" in its New menu.
const NEW: &str = "--new";

/// What the uninstaller of the .msi asks for.
const UNDO_DEFAULT: &str = "--undo-default";

/// Whether a launch only has to put the earlier default programs back.
pub fn undoes_default(args: &[String]) -> bool {
    matches!(args, [_, flag] if flag == UNDO_DEFAULT)
}

/// The path that Explorer suggests for a new file, if a launch asks for one.
pub fn new_file_in(args: &[String]) -> Option<&Path> {
    match args {
        [_, flag, path, ..] if flag == NEW => Some(Path::new(path)),
        _ => None,
    }
}

/// The name of a new file, which gets its real one when it is first saved. The window knows it too.
const UNTITLED: &str = "Untitled";

/// Creates an empty file in the folder of `suggested`, under the first name that is free.
pub fn create_new_file(suggested: &Path) -> io::Result<PathBuf> {
    let mut number = 1;
    loop {
        let path = suggested.with_file_name(match number {
            1 => UNTITLED.to_string(),
            _ => format!("{UNTITLED} ({number})"),
        });
        match File::create_new(&path) {
            Ok(_) => return Ok(path),
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => number += 1,
            Err(error) => return Err(error),
        }
    }
}

/// Keeps files until the window asks for them, so that none is lost while it is still loading.
#[derive(Default)]
pub struct WaitingFiles(Mutex<Vec<PathBuf>>);

impl WaitingFiles {
    pub fn add(&self, files: Vec<PathBuf>) {
        self.0.lock().unwrap_or_else(PoisonError::into_inner).extend(files);
    }

    pub fn take(&self) -> Vec<PathBuf> {
        std::mem::take(&mut *self.0.lock().unwrap_or_else(PoisonError::into_inner))
    }
}
