//! Files that arrive from outside: from Explorer or the command line, at the start or later.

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
