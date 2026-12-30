//! The file engine: the only part of JazzPad that reads and writes the user's files.

use serde::Serialize;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

const UTF8_BOM: &[u8] = b"\xEF\xBB\xBF";

/// Characters of the file's name used in a temporary name. Windows allows 255 per name,
/// and the rest of the temporary name has to fit as well.
const MAX_TEMP_STEM_CHARS: usize = 100;

/// Waits between attempts to use a file that a virus scanner or sync client holds open.
const LOCK_RETRY_DELAYS_MS: [u64; 5] = [10, 20, 40, 80, 160];

// What Windows reports while another program has the file open.
const ACCESS_DENIED: i32 = 5;
const SHARING_VIOLATION: i32 = 32;
const LOCK_VIOLATION: i32 = 33;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum FileErrorKind {
    NotUtf8,
    ReadOnly,
    Other,
}

#[derive(Debug, Clone, Serialize)]
pub struct FileError {
    pub kind: FileErrorKind,
    pub message: String,
}

#[derive(Debug)]
pub struct OpenedFile {
    /// UTF-8, without the byte order mark.
    pub text: Vec<u8>,
    pub bom: bool,
}

impl FileError {
    fn new(kind: FileErrorKind, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
        }
    }
}

impl From<io::Error> for FileError {
    fn from(error: io::Error) -> Self {
        let message = match error.raw_os_error() {
            Some(SHARING_VIOLATION | LOCK_VIOLATION) if cfg!(windows) => {
                "The file is in use by another program.".to_string()
            }
            _ => match error.kind() {
                io::ErrorKind::NotFound => "The file no longer exists.".to_string(),
                io::ErrorKind::PermissionDenied => {
                    "Windows denied access. The file may be protected, or in use by another program."
                        .to_string()
                }
                io::ErrorKind::StorageFull => "The disk is full.".to_string(),
                _ => error.to_string(),
            },
        };
        Self::new(FileErrorKind::Other, message)
    }
}

pub fn open_file(path: &Path) -> Result<OpenedFile, FileError> {
    if path.is_dir() {
        return Err(FileError::new(FileErrorKind::Other, "This is a folder, not a file."));
    }
    let mut text = retry_while_locked(|| fs::read(path))?;
    let bom = text.starts_with(UTF8_BOM);
    if bom {
        text.drain(..UTF8_BOM.len());
    }
    if std::str::from_utf8(&text).is_err() {
        return Err(FileError::new(
            FileErrorKind::NotUtf8,
            "This file is not UTF-8 text. JazzPad cannot open it yet without damaging it.",
        ));
    }
    Ok(OpenedFile { text, bom })
}

/// Replaces the file only once the new version is fully on disk.
pub fn save_file(path: &Path, text: &[u8], bom: bool) -> Result<(), FileError> {
    let target = resolve_target(path)?;
    // Renaming would replace a read-only file, which writing to it never does.
    if fs::metadata(&target).is_ok_and(|metadata| metadata.permissions().readonly()) {
        return Err(FileError::new(FileErrorKind::ReadOnly, "The file is read-only."));
    }
    let temporary = temporary_sibling(&target);
    let result = write_new_file(&temporary, text, bom)
        .and_then(|()| retry_while_locked(|| fs::rename(&temporary, &target)));
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    Ok(result?)
}

/// The file to replace: the one a symbolic link points to, not the link itself.
fn resolve_target(path: &Path) -> Result<PathBuf, FileError> {
    match fs::symlink_metadata(path) {
        Ok(_) => fs::canonicalize(path).map_err(|error| match error.kind() {
            io::ErrorKind::NotFound => FileError::new(
                FileErrorKind::Other,
                "This is a link to a file that no longer exists.",
            ),
            _ => error.into(),
        }),
        Err(_) if path.parent().is_some_and(Path::is_dir) => Ok(path.to_path_buf()),
        Err(_) => Err(FileError::new(
            FileErrorKind::Other,
            "The folder no longer exists.",
        )),
    }
}

fn temporary_sibling(target: &Path) -> PathBuf {
    static SEQUENCE: AtomicU64 = AtomicU64::new(0);
    let sequence = SEQUENCE.fetch_add(1, Ordering::Relaxed);
    let name: String = target
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .chars()
        .take(MAX_TEMP_STEM_CHARS)
        .collect();
    target.with_file_name(format!(
        ".{name}.jazzpad-{}-{sequence}.tmp",
        std::process::id()
    ))
}

fn write_new_file(path: &Path, text: &[u8], bom: bool) -> io::Result<()> {
    let mut file = fs::File::create(path)?;
    if bom {
        file.write_all(UTF8_BOM)?;
    }
    file.write_all(text)?;
    // Without this, a power cut could leave an empty file behind.
    file.sync_all()
}

fn retry_while_locked<T>(attempt: impl Fn() -> io::Result<T>) -> io::Result<T> {
    for delay in LOCK_RETRY_DELAYS_MS {
        match attempt() {
            Err(error) if is_transient_lock(&error) => {
                std::thread::sleep(Duration::from_millis(delay));
            }
            result => return result,
        }
    }
    attempt()
}

fn is_transient_lock(error: &io::Error) -> bool {
    cfg!(windows)
        && matches!(
            error.raw_os_error(),
            Some(ACCESS_DENIED | SHARING_VIOLATION | LOCK_VIOLATION)
        )
}
