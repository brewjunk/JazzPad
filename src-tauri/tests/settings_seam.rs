//! What JazzPad remembers between starts, tested on real files.

use jazzpad_lib::settings::{Remembered, Settings, Tabs, Theme};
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
fn the_tabs_are_remembered_in_order() {
    let dir = tempfile::tempdir().unwrap();
    assert_eq!(Tabs::load(dir.path()), Tabs::default());
    let paths = ["C:/b.txt", "C:/\u{e9} \u{1f408}.py", "C:/a.txt"].map(String::from).to_vec();
    let tabs = Tabs { paths, active: Some(1) };
    tabs.save(dir.path()).unwrap();
    assert_eq!(Tabs::load(dir.path()), tabs);

    fs::write(dir.path().join("tabs.json"), "{\"paths\": [\"C:/b").unwrap();
    assert_eq!(Tabs::load(dir.path()), Tabs::default());
}

#[test]
fn damaged_settings_count_as_none() {
    let dir = tempfile::tempdir().unwrap();
    for damaged in ["", "{\"theme\":", "{\"theme\":\"purple\"}", "[]"] {
        fs::write(dir.path().join("settings.json"), damaged).unwrap();
        assert_eq!(Settings::load(dir.path()), Settings::default(), "{damaged}");
    }
}
