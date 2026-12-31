//! Uses made-up file types in the real registry, because only Windows knows what opens a file.
#![cfg(windows)]

use jazzpad_lib::defaults::{make_default, make_default_for, undo_default_for, Defaults};
use winreg::{enums::HKEY_CURRENT_USER, RegKey};

const APP: &str = r"Software\JazzPadTest";
const FREE: &str = ".jazzpadtestfree";
const TAKEN: &str = ".jazzpadtesttaken";
const CHOSEN: &str = ".jazzpadtestchosen";
const FILE_EXTS: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts";

/// Removes everything the test made, also when it fails.
struct CleanUp;

impl Drop for CleanUp {
    fn drop(&mut self) {
        let user = RegKey::predef(HKEY_CURRENT_USER);
        let _ = user.delete_subkey_all(APP);
        for kind in ["JazzPadTest.code", "JazzPadTest.other"] {
            let _ = user.delete_subkey_all(format!(r"Software\Classes\{kind}"));
        }
        for extension in [FREE, TAKEN, CHOSEN] {
            let _ = user.delete_subkey_all(format!(r"Software\Classes\{extension}"));
            let _ = user.delete_subkey_all(format!(r"{FILE_EXTS}\{extension}"));
        }
    }
}

#[test]
fn free_types_are_taken_and_chosen_ones_are_left() {
    let _clean_up = CleanUp;
    let user = RegKey::predef(HKEY_CURRENT_USER);
    let set = |key: &str, name: &str, value: &str| {
        user.create_subkey(key).unwrap().0.set_value(name, &value).unwrap();
    };
    let get = |key: &str, name: &str| user.open_subkey(key).unwrap().get_value::<String, _>(name);
    for kind in ["code", "other"] {
        set(&format!(r"Software\Classes\JazzPadTest.{kind}\shell\open\command"), "", "notepad.exe %1");
    }
    for extension in [FREE, TAKEN, CHOSEN] {
        set(&format!(r"{APP}\Capabilities\FileAssociations"), extension, "JazzPadTest.code");
    }
    set(&format!(r"Software\Classes\{TAKEN}"), "", "JazzPadTest.other");
    set(&format!(r"Software\Classes\{CHOSEN}"), "", "JazzPadTest.other");
    set(&format!(r"{FILE_EXTS}\{CHOSEN}\UserChoice"), "ProgId", "JazzPadTest.other");

    let expected = Defaults { total: 3, left: vec![CHOSEN.into()] };
    assert_eq!(make_default_for(APP).unwrap(), expected);
    // Once more must not forget what was there before.
    assert_eq!(make_default_for(APP).unwrap(), expected);
    assert_eq!(get(&format!(r"{APP}\Earlier"), TAKEN).unwrap(), "JazzPadTest.other");
    assert_eq!(get(&format!(r"{APP}\Earlier"), FREE).unwrap(), "");
    assert!(get(&format!(r"{APP}\Earlier"), CHOSEN).is_err());
    assert_eq!(get(&format!(r"Software\Classes\{CHOSEN}"), "").unwrap(), "JazzPadTest.other");

    undo_default_for(APP).unwrap();
    assert_eq!(get(&format!(r"Software\Classes\{TAKEN}"), "").unwrap(), "JazzPadTest.other");
    assert_eq!(get(&format!(r"Software\Classes\{CHOSEN}"), "").unwrap(), "JazzPadTest.other");
    assert!(user.open_subkey(format!(r"Software\Classes\{FREE}")).is_err());
    assert!(user.open_subkey(format!(r"{APP}\Earlier")).is_err());
    // Without anything to undo, nothing happens.
    undo_default_for(APP).unwrap();
}

/// scripts/test-installers.ps1 runs this after installing JazzPad on a machine that is thrown away.
#[test]
#[ignore = "changes the default programs of this PC"]
fn an_installed_jazzpad_becomes_the_default() {
    assert_eq!(std::env::var("JAZZPAD_TEST_MACHINE").as_deref(), Ok("1"), "only for a test machine");
    let defaults = make_default().unwrap();
    assert_eq!(defaults.total, 39);
    println!("left: {:?}", defaults.left);
    assert!(!defaults.left.contains(&".toml".to_string()));
}

#[test]
fn nothing_happens_without_the_installer() {
    assert!(make_default_for(r"Software\JazzPadTestMissing").is_err());
}
