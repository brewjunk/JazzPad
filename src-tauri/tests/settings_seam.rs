//! What JazzPad remembers between starts, tested on real files.

use jazzpad_lib::settings::{Settings, Theme};
use std::fs;

#[test]
fn the_picked_theme_is_remembered() {
    let dir = tempfile::tempdir().unwrap();
    // The data folder does not exist before the first start.
    let folder = dir.path().join("com.jazzpad.app");
    assert_eq!(Settings::load(&folder).theme, None);

    let settings = Settings { theme: Some(Theme::Dark) };
    settings.save(&folder).unwrap();

    assert_eq!(Settings::load(&folder), settings);
}

#[test]
fn damaged_settings_count_as_none() {
    let dir = tempfile::tempdir().unwrap();
    for damaged in ["", "{\"theme\":", "{\"theme\":\"purple\"}", "[]"] {
        fs::write(dir.path().join("settings.json"), damaged).unwrap();
        assert_eq!(Settings::load(dir.path()), Settings::default(), "{damaged}");
    }
}
