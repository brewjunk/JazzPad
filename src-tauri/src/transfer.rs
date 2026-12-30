//! How file contents travel to and from the window: as raw bytes, because turning them into JSON
//! would be slow for large files. `src/lib/tauriIpc.ts` is the other side.

use crate::encoding::Format;
use crate::files::{FileError, OpenedFile};
use percent_encoding::percent_decode;
use serde::Deserialize;
use std::path::PathBuf;

/// The request header with the `SaveHeader`.
pub const FILE_HEADER: &str = "x-jazzpad-file";

/// Everything about a file to save but its text. It travels as percent-encoded JSON.
#[derive(Debug, Deserialize)]
pub struct SaveHeader {
    pub path: PathBuf,
    #[serde(flatten)]
    pub format: Format,
}

impl SaveHeader {
    pub fn parse(header: &[u8]) -> Result<Self, FileError> {
        let json: Vec<u8> = percent_decode(header).collect();
        serde_json::from_slice(&json).map_err(|error| FileError(error.to_string()))
    }
}

/// The length of the header (u32, little endian), the header as JSON, and the text.
pub fn opened_frame(opened: &OpenedFile) -> Result<Vec<u8>, FileError> {
    let header =
        serde_json::to_string(&opened.format).map_err(|error| FileError(error.to_string()))?;
    let mut frame = Vec::with_capacity(4 + header.len() + opened.text.len());
    frame.extend_from_slice(&(header.len() as u32).to_le_bytes());
    frame.extend_from_slice(header.as_bytes());
    frame.extend_from_slice(opened.text.as_bytes());
    Ok(frame)
}
