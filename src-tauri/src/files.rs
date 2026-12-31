//! The file engine: the only part of JazzPad that reads and writes the user's files.

use crate::encoding::{decode, encode, Format};
use crate::version::{check_contents, Check, Version};
use serde::Serialize;
use std::fs;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

/// The largest file that opens, in megabytes. It comes from the measurements in ticket #11.
pub const LARGEST_MB: u64 = 100;
const BYTES_PER_MB: u64 = 1024 * 1024;

/// Characters of the file's name used in a temporary name. Windows allows 255 per name,
/// and the rest of the temporary name has to fit as well.
const MAX_TEMP_STEM_CHARS: usize = 100;

/// Waits between attempts to use a file that a virus scanner or sync client holds open.
const LOCK_RETRY_DELAYS_MS: [u64; 5] = [10, 20, 40, 80, 160];

// What Windows reports while another program has the file open.
const ACCESS_DENIED: i32 = 5;
const SHARING_VIOLATION: i32 = 32;
const LOCK_VIOLATION: i32 = 33;
const UNABLE_TO_REMOVE_REPLACED: i32 = 1175;

/// Why a file could not be opened or saved, in words for the user.
#[derive(Debug, Clone, Serialize)]
pub struct FileError(pub String);

#[derive(Debug)]
pub struct OpenedFile {
    /// Without the byte order mark.
    pub text: String,
    pub format: Format,
    pub version: Version,
}

/// How saving went. Only `Saved` has changed the file.
#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "state", rename_all = "lowercase")]
pub enum SaveOutcome {
    Saved { version: Version },
    /// The first character that the encoding does not have.
    Misfit { character: char },
    /// The file on disk is not the one that was seen last.
    Changed,
}

impl From<&str> for FileError {
    fn from(message: &str) -> Self {
        Self(message.to_string())
    }
}

impl From<io::Error> for FileError {
    fn from(error: io::Error) -> Self {
        match error.raw_os_error() {
            Some(SHARING_VIOLATION | LOCK_VIOLATION | UNABLE_TO_REMOVE_REPLACED) if cfg!(windows) => {
                "The file is in use by another program.".into()
            }
            _ => match error.kind() {
                io::ErrorKind::NotFound => "The file no longer exists.".into(),
                io::ErrorKind::PermissionDenied => {
                    "Windows denied access. The file may be protected, or in use by another program."
                        .into()
                }
                io::ErrorKind::StorageFull => "The disk is full.".into(),
                _ => Self(error.to_string()),
            },
        }
    }
}

pub fn open_file(path: &Path) -> Result<OpenedFile, FileError> {
    if path.is_dir() {
        return Err("This is a folder, not a file.".into());
    }
    let too_large = |length: u64| -> FileError {
        FileError(format!(
            "This file has {} MB. JazzPad opens files of up to {LARGEST_MB} MB.",
            length.div_ceil(BYTES_PER_MB)
        ))
    };
    let length = retry_while_locked(|| fs::metadata(path))?.len();
    if !is_openable(length) {
        return Err(too_large(length));
    }
    let (bytes, version) = retry_while_locked(|| read_file(path))?;
    // It may have grown meanwhile.
    if !is_openable(bytes.len() as u64) {
        return Err(too_large(bytes.len() as u64));
    }
    let (text, format) = decode(bytes)?;
    Ok(OpenedFile { text, format, version })
}

pub fn is_openable(length: u64) -> bool {
    length <= LARGEST_MB * BYTES_PER_MB
}

fn read_file(path: &Path) -> io::Result<(Vec<u8>, Version)> {
    let file = fs::File::open(path)?;
    let metadata = file.metadata()?;
    let mut bytes = Vec::with_capacity(usize::try_from(metadata.len()).unwrap_or(0));
    // One byte more is enough to see that it is too large.
    (&file).take(LARGEST_MB * BYTES_PER_MB + 1).read_to_end(&mut bytes)?;
    let version = Version::new(&metadata, &bytes);
    Ok((bytes, version))
}

/// The same answer for every path that leads to the same file, whatever its case, slashes, short
/// (8.3) names, `\\?\` prefix or symbolic links. The file does not have to exist.
pub fn identify(path: &Path) -> String {
    let in_real_folder = || {
        let path = std::path::absolute(path).ok()?;
        Some(fs::canonicalize(path.parent()?).ok()?.join(path.file_name()?))
    };
    fs::canonicalize(path)
        .ok()
        .or_else(in_real_folder)
        .unwrap_or_else(|| path.to_path_buf())
        .to_string_lossy()
        .into_owned()
}

/// Removes a file that JazzPad created for Explorer, once its text has a name. One that got any
/// contents stays.
pub fn remove_empty_file(path: &Path) -> Result<(), FileError> {
    let is_empty = std::fs::metadata(path).is_ok_and(|file| file.is_file() && file.len() == 0);
    if is_empty {
        std::fs::remove_file(path).map_err(|error| FileError(error.to_string()))?;
    }
    Ok(())
}

/// Replaces the file only once the new version is fully on disk. With `seen`, it replaces only that
/// version of the file.
pub fn save_file(
    path: &Path,
    text: &str,
    format: Format,
    seen: Option<&Version>,
) -> Result<SaveOutcome, FileError> {
    let bytes = match encode(text, format) {
        Ok(bytes) => bytes,
        Err(character) => return Ok(SaveOutcome::Misfit { character }),
    };
    if seen.is_some_and(|seen| matches!(check_contents(path, seen), Check::Changed { .. })) {
        return Ok(SaveOutcome::Changed);
    }
    let version = replace_file(path, &bytes)?;
    Ok(SaveOutcome::Saved { version })
}

fn replace_file(path: &Path, bytes: &[u8]) -> Result<Version, FileError> {
    let target = resolve_target(path)?;
    // Renaming would replace a read-only file, which writing to it never does.
    if fs::metadata(&target).is_ok_and(|metadata| metadata.permissions().readonly()) {
        return Err("The file is read-only.".into());
    }
    let is_new = !target.exists();
    let temporary = temporary_sibling(&target);
    let result = write_new_file(&temporary, bytes)
        .and_then(|version| retry_while_locked(|| replace_with(&temporary, &target)).map(|()| version));
    // Without the original, the new version is the only copy left.
    if result.is_err() && (is_new || target.exists()) {
        let _ = fs::remove_file(&temporary);
    }
    Ok(result?)
}

/// The file to replace: the one a symbolic link points to, not the link itself.
fn resolve_target(path: &Path) -> Result<PathBuf, FileError> {
    match fs::symlink_metadata(path) {
        Ok(_) => fs::canonicalize(path).map_err(|error| match error.kind() {
            io::ErrorKind::NotFound => "This is a link to a file that no longer exists.".into(),
            _ => error.into(),
        }),
        Err(_) if path.parent().is_some_and(Path::is_dir) => Ok(path.to_path_buf()),
        Err(_) => Err("The folder no longer exists.".into()),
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

/// Moves the finished new version over `target`, which may not exist yet.
#[cfg(windows)]
fn replace_with(temporary: &Path, target: &Path) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::{
        ReplaceFileW, REPLACEFILE_IGNORE_ACL_ERRORS, REPLACEFILE_IGNORE_MERGE_ERRORS,
    };

    if !target.exists() {
        return fs::rename(temporary, target);
    }
    let wide = |path: &Path| -> Vec<u16> { path.as_os_str().encode_wide().chain([0]).collect() };
    let (target_name, temporary_name) = (wide(target), wide(temporary));
    // Unlike a rename, this keeps the attributes, permissions and other data that Windows stores
    // with the file.
    // SAFETY: both names end with a zero and outlive the call. The other pointers may be null.
    let replaced = unsafe {
        ReplaceFileW(
            target_name.as_ptr(),
            temporary_name.as_ptr(),
            std::ptr::null(),
            REPLACEFILE_IGNORE_MERGE_ERRORS | REPLACEFILE_IGNORE_ACL_ERRORS,
            std::ptr::null(),
            std::ptr::null(),
        )
    };
    if replaced != 0 {
        return Ok(());
    }
    let error = io::Error::last_os_error();
    if is_transient_lock(&error) {
        return Err(error);
    }
    // Some network drives cannot do this, and a failure halfway can leave only the new version,
    // still under its temporary name. A rename is right for both.
    fs::rename(temporary, target)
}

#[cfg(not(windows))]
fn replace_with(temporary: &Path, target: &Path) -> io::Result<()> {
    fs::rename(temporary, target)
}

fn write_new_file(path: &Path, bytes: &[u8]) -> io::Result<Version> {
    let mut file = fs::File::create(path)?;
    file.write_all(bytes)?;
    // Without this, a power cut could leave an empty file behind.
    file.sync_all()?;
    // Moving the file keeps its time. Looking only after that could take the time of a change by
    // another program for our own.
    Ok(Version::new(&file.metadata()?, bytes))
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
            Some(
                ACCESS_DENIED | SHARING_VIOLATION | LOCK_VIOLATION | UNABLE_TO_REMOVE_REPLACED
            )
        )
}
