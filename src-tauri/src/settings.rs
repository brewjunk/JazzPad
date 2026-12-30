//! What JazzPad remembers between starts, in its own data folder.

use crate::encoding::Format;
use crate::files::{save_file, FileError};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::fs;
use std::path::Path;

/// Something with a small JSON file of its own.
pub trait Remembered: Default + Serialize + DeserializeOwned {
    const FILE_NAME: &'static str;

    /// Missing or damaged data must never stop JazzPad from starting, so it counts as none.
    fn load(folder: &Path) -> Self {
        fs::read(folder.join(Self::FILE_NAME))
            .ok()
            .and_then(|json| serde_json::from_slice(&json).ok())
            .unwrap_or_default()
    }

    fn save(&self, folder: &Path) -> Result<(), FileError> {
        fs::create_dir_all(folder)?;
        let json = serde_json::to_string_pretty(self).map_err(|error| FileError(error.to_string()))?;
        save_file(&folder.join(Self::FILE_NAME), &json, Format::default(), None)?;
        Ok(())
    }
}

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

impl Remembered for Settings {
    const FILE_NAME: &'static str = "settings.json";
}

/// The open tabs, without files that were never saved.
#[derive(Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Tabs {
    pub paths: Vec<String>,
    /// Which of the paths was on screen. `None` for a file that was never saved.
    pub active: Option<usize>,
}

impl Remembered for Tabs {
    const FILE_NAME: &'static str = "tabs.json";
}
