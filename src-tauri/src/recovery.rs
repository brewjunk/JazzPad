//! Copies of unsaved text, in JazzPad's own data folder, for the start after a crash. This never
//! touches the user's files.

use crate::encoding::Format;
use crate::files::{replace_file, FileError};
use crate::version::Version;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

const FOLDER: &str = "recovery";
const EXTENSION: &str = "copy";
const DAMAGED: &str = "damaged";

/// Everything about a copy but its text.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CopyHeader {
    /// Chosen by the window: letters, digits and "-".
    pub id: String,
    /// `None` for a file that was never saved.
    pub path: Option<String>,
    #[serde(flatten)]
    pub format: Format,
    /// The version of the file that the text is based on.
    pub seen: Option<Version>,
    /// Of the text, in bytes. Tells whether all of it arrived on disk.
    pub length: usize,
}

/// What a start finds.
#[derive(Debug, Default, PartialEq, Eq, Serialize)]
pub struct Copies {
    /// Sorted by id.
    pub usable: Vec<CopyHeader>,
    /// Where copies are that cannot be read. They are only reported once.
    pub damaged: Vec<PathBuf>,
}

/// `frame` is the length of the header (u32, little endian), the header as JSON, and the text. It
/// replaces the copy with the same id.
pub fn store(data_folder: &Path, frame: &[u8]) -> Result<(), FileError> {
    let header = parse(frame).ok_or("The recovery copy did not arrive whole.")?;
    let path = path_of(data_folder, &header.id)?;
    fs::create_dir_all(data_folder.join(FOLDER))?;
    replace_file(&path, frame)?;
    Ok(())
}

pub fn list(data_folder: &Path) -> Copies {
    let mut copies = Copies::default();
    let Ok(entries) = fs::read_dir(data_folder.join(FOLDER)) else {
        return copies;
    };
    for path in entries.flatten().map(|entry| entry.path()) {
        if path.extension().is_none_or(|extension| extension != EXTENSION) {
            continue;
        }
        let header = fs::read(&path).ok().and_then(|frame| parse(&frame));
        match header.filter(|header| path_of(data_folder, &header.id).is_ok_and(|own| own == path)) {
            Some(header) => copies.usable.push(header),
            None => {
                // Kept, because a person may still find some of the text in it.
                let damaged = path.with_extension(DAMAGED);
                let moved = fs::rename(&path, &damaged).is_ok();
                copies.damaged.push(if moved { damaged } else { path });
            }
        }
    }
    copies.usable.sort_by(|a, b| a.id.cmp(&b.id));
    copies
}

/// The same bytes that were stored.
pub fn load(data_folder: &Path, id: &str) -> Result<Vec<u8>, FileError> {
    Ok(fs::read(path_of(data_folder, id)?)?)
}

/// It is fine if some of them do not exist.
pub fn discard(data_folder: &Path, ids: &[String]) -> Result<(), FileError> {
    for id in ids {
        match fs::remove_file(path_of(data_folder, id)?) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(error.into()),
            _ => {}
        }
    }
    Ok(())
}

fn parse(frame: &[u8]) -> Option<CopyHeader> {
    let (length, rest) = frame.split_first_chunk::<4>()?;
    let (header, text) = rest.split_at_checked(u32::from_le_bytes(*length) as usize)?;
    let header: CopyHeader = serde_json::from_slice(header).ok()?;
    (text.len() == header.length && std::str::from_utf8(text).is_ok()).then_some(header)
}

fn path_of(data_folder: &Path, id: &str) -> Result<PathBuf, FileError> {
    let is_plain = |character: char| character.is_ascii_alphanumeric() || character == '-';
    if id.is_empty() || !id.chars().all(is_plain) {
        return Err("This is not the name of a recovery copy.".into());
    }
    Ok(data_folder.join(FOLDER).join(id).with_extension(EXTENSION))
}
