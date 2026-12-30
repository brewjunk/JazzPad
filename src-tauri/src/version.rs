//! Tells whether a file on disk is still the one that JazzPad last read or wrote.

use crate::files::is_openable;
use serde::{Deserialize, Serialize};
use std::fs::{File, Metadata};
use std::hash::{DefaultHasher, Hasher};
use std::io::{self, Read};
use std::path::Path;
use std::time::UNIX_EPOCH;

/// What a file held at some moment. The window keeps it, and hands it back unread.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Version {
    /// As text, because JavaScript has no whole numbers of this size.
    modified: String,
    length: u64,
    hash: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "state", rename_all = "lowercase")]
pub enum Check {
    /// The version can have a newer time, if something wrote the same contents again.
    Same { version: Version },
    Changed { version: Version },
    Missing,
    /// For example because another program has the file open. Asking again may help.
    Unknown,
}

impl Version {
    /// `metadata` must be from before the contents were read, so that a later change is noticed.
    pub fn new(metadata: &Metadata, contents: &[u8]) -> Self {
        let mut hasher = DefaultHasher::new();
        hasher.write(contents);
        Self::with_hash(metadata, contents.len() as u64, &hasher)
    }

    fn with_hash(metadata: &Metadata, length: u64, hasher: &DefaultHasher) -> Self {
        Self { modified: modified(metadata), length, hash: format!("{:x}", hasher.finish()) }
    }

    /// Reads the file in pieces, so that a large one takes no memory.
    fn of_file(path: &Path) -> io::Result<Self> {
        let mut file = File::open(path)?;
        let metadata = file.metadata()?;
        let mut hasher = DefaultHasher::new();
        let mut piece = vec![0; 1 << 20];
        let mut length = 0;
        loop {
            match file.read(&mut piece)? {
                0 => return Ok(Self::with_hash(&metadata, length, &hasher)),
                read => {
                    hasher.write(&piece[..read]);
                    length += read as u64;
                }
            }
        }
    }

    fn has_contents_of(&self, other: &Self) -> bool {
        self.length == other.length && self.hash == other.hash
    }
}

fn modified(metadata: &Metadata) -> String {
    let time = metadata.modified().ok().and_then(|time| time.duration_since(UNIX_EPOCH).ok());
    time.map_or_else(String::new, |time| time.as_nanos().to_string())
}

/// Quick as long as the time and length of the file are the same: then it is not read.
pub fn check(path: &Path, known: &Version) -> Check {
    match path.metadata() {
        Ok(metadata) if metadata.len() == known.length && modified(&metadata) == known.modified => {
            Check::Same { version: known.clone() }
        }
        // Certainly another file, and too large to read each time it grows.
        Ok(metadata) if !is_openable(metadata.len()) => Check::Changed {
            version: Version {
                modified: modified(&metadata),
                length: metadata.len(),
                hash: String::new(),
            },
        },
        Ok(_) => check_contents(path, known),
        Err(error) => without_file(&error),
    }
}

/// Reads the file in any case.
pub fn check_contents(path: &Path, known: &Version) -> Check {
    match Version::of_file(path) {
        Ok(version) if version.has_contents_of(known) => Check::Same { version },
        Ok(version) => Check::Changed { version },
        Err(error) => without_file(&error),
    }
}

fn without_file(error: &io::Error) -> Check {
    match error.kind() {
        io::ErrorKind::NotFound => Check::Missing,
        _ => Check::Unknown,
    }
}
