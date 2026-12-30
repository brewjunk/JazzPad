//! What JazzPad remembers between starts, in its own data folder.

use crate::encoding::Format;
use crate::files::{save_file, FileError};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

const FILE_NAME: &str = "settings.json";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    Light,
    Dark,
}

#[derive(Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// `None` until the user picks one: then JazzPad follows Windows.
    pub theme: Option<Theme>,
}

impl Settings {
    /// Missing or damaged settings must never stop JazzPad from starting, so those are the defaults.
    pub fn load(folder: &Path) -> Self {
        fs::read(folder.join(FILE_NAME))
            .ok()
            .and_then(|json| serde_json::from_slice(&json).ok())
            .unwrap_or_default()
    }

    pub fn save(&self, folder: &Path) -> Result<(), FileError> {
        fs::create_dir_all(folder)?;
        let json = serde_json::to_string_pretty(self).map_err(|error| FileError(error.to_string()))?;
        save_file(&folder.join(FILE_NAME), &json, Format::default())?;
        Ok(())
    }
}
