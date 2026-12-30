//! Copies of unsaved text, in JazzPad's own data folder, for the start after a crash. This never
//! touches the user's files.

use crate::encoding::Format;
use crate::files::FileError;
use crate::version::Version;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

const FOLDER: &str = "recovery";
const EXTENSION: &str = "copy";
/// A copy that is still being written.
const UNFINISHED: &str = "part";
const DAMAGED: &str = "damaged";

/// Says where a part of a text belongs. It travels as JSON in the request header `PART_HEADER`.
#[derive(Debug, Deserialize)]
pub struct PartHeader {
    pub id: String,
    /// How many bytes of the text came before.
    pub offset: u64,
}

pub const PART_HEADER: &str = "x-jazzpad-copy";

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

/// Writes the next part of a text. In parts, because handing over a large text at once would hold
/// up the window. An earlier copy with this id stays until `finish`.
pub fn append(data_folder: &Path, part: &PartHeader, text: &[u8]) -> Result<(), FileError> {
    let path = path_of(data_folder, &part.id, UNFINISHED)?;
    if part.offset == 0 {
        fs::create_dir_all(data_folder.join(FOLDER))?;
        fs::write(&path, text)?;
        return Ok(());
    }
    if fs::metadata(&path)?.len() != part.offset {
        return Err("A part of the recovery copy is missing.".into());
    }
    fs::OpenOptions::new().append(true).open(&path)?.write_all(text)?;
    Ok(())
}

/// Puts the parts in place of an earlier copy. The file has the text, the header as JSON, and the
/// length of the header (u32, little endian).
pub fn finish(data_folder: &Path, header: &CopyHeader) -> Result<(), FileError> {
    let unfinished = path_of(data_folder, &header.id, UNFINISHED)?;
    if fs::metadata(&unfinished)?.len() != header.length as u64 {
        return Err("The recovery copy did not arrive whole.".into());
    }
    let json = serde_json::to_vec(header).map_err(|error| FileError(error.to_string()))?;
    let mut file = fs::OpenOptions::new().append(true).open(&unfinished)?;
    file.write_all(&json)?;
    file.write_all(&(json.len() as u32).to_le_bytes())?;
    file.sync_all()?;
    drop(file);
    fs::rename(&unfinished, path_of(data_folder, &header.id, EXTENSION)?)?;
    Ok(())
}

pub fn list(data_folder: &Path) -> Copies {
    let mut copies = Copies::default();
    let Ok(entries) = fs::read_dir(data_folder.join(FOLDER)) else {
        return copies;
    };
    for path in entries.flatten().map(|entry| entry.path()) {
        let extension = path.extension().unwrap_or_default();
        if extension == UNFINISHED {
            // The copy from before it is still there.
            let _ = fs::remove_file(&path);
        }
        if extension != EXTENSION {
            continue;
        }
        let is_own = |header: &CopyHeader| {
            path_of(data_folder, &header.id, EXTENSION).is_ok_and(|own| own == path)
        };
        let bytes = fs::read(&path).unwrap_or_default();
        match parse(&bytes).map(|(header, _)| header).filter(is_own) {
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

/// The text of a copy.
pub fn load(data_folder: &Path, id: &str) -> Result<Vec<u8>, FileError> {
    let mut bytes = fs::read(path_of(data_folder, id, EXTENSION)?)?;
    let length = parse(&bytes).ok_or("The copy is damaged.")?.1.len();
    bytes.truncate(length);
    Ok(bytes)
}

/// It is fine if some of them do not exist.
pub fn discard(data_folder: &Path, ids: &[String]) -> Result<(), FileError> {
    for id in ids {
        match fs::remove_file(path_of(data_folder, id, EXTENSION)?) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(error.into()),
            _ => {}
        }
    }
    Ok(())
}

fn parse(bytes: &[u8]) -> Option<(CopyHeader, &str)> {
    let (rest, length) = bytes.split_last_chunk::<4>()?;
    let start = rest.len().checked_sub(u32::from_le_bytes(*length) as usize)?;
    let (text, header) = rest.split_at(start);
    let header: CopyHeader = serde_json::from_slice(header).ok()?;
    let text = std::str::from_utf8(text).ok()?;
    (text.len() == header.length).then_some((header, text))
}

fn path_of(data_folder: &Path, id: &str, extension: &str) -> Result<PathBuf, FileError> {
    let is_plain = |character: char| character.is_ascii_alphanumeric() || character == '-';
    if id.is_empty() || !id.chars().all(is_plain) {
        return Err("This is not the name of a recovery copy.".into());
    }
    Ok(data_folder.join(FOLDER).join(id).with_extension(extension))
}
