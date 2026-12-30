//! The file engine, tested on real files. Expected bytes are written out by hand.

use jazzpad_lib::files::{identify, open_file, save_file};
use std::fs;
use std::path::PathBuf;
use tempfile::TempDir;

fn file_with(bytes: &[u8]) -> (TempDir, PathBuf) {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("note.txt");
    fs::write(&path, bytes).unwrap();
    (dir, path)
}

fn names_in(dir: &TempDir) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir.path())
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    names.sort();
    names
}

fn set_readonly(path: &PathBuf, readonly: bool) {
    let mut permissions = fs::metadata(path).unwrap().permissions();
    permissions.set_readonly(readonly);
    fs::set_permissions(path, permissions).unwrap();
}

#[test]
fn an_unedited_file_is_saved_with_the_same_bytes() {
    let samples: [&[u8]; 6] = [
        b"",
        b"one\r\ntwo\nthree\rfour  \r\n\r\n",
        b"no final newline\t ",
        "caf\u{e9} \u{1f408} \u{2028}\r\n".as_bytes(),
        b"\xEF\xBB\xBFwith a BOM\r\n",
        b"\xEF\xBB\xBF\xEF\xBB\xBFtwo BOMs",
    ];
    for bytes in samples {
        let (_dir, path) = file_with(bytes);
        let opened = open_file(&path).unwrap();
        save_file(&path, &opened.text, opened.bom).unwrap();
        assert_eq!(fs::read(&path).unwrap(), bytes);
    }
}

#[test]
fn the_byte_order_mark_is_not_part_of_the_text() {
    let (_dir, path) = file_with(b"\xEF\xBB\xBFhello");
    let opened = open_file(&path).unwrap();
    assert_eq!(opened.text, b"hello");
    assert!(opened.bom);
}

#[test]
fn a_file_that_is_not_utf8_is_refused_with_a_reason() {
    let (_dir, path) = file_with(b"caf\xE9");
    let error = open_file(&path).unwrap_err();
    assert!(error.0.contains("UTF-8"), "{}", error.0);
}

#[test]
fn a_missing_file_and_a_folder_are_refused_with_a_reason() {
    let dir = tempfile::tempdir().unwrap();
    let missing = open_file(&dir.path().join("gone.txt")).unwrap_err();
    assert!(missing.0.contains("no longer exists"), "{}", missing.0);
    let folder = open_file(dir.path()).unwrap_err();
    assert!(folder.0.contains("folder"), "{}", folder.0);
}

#[test]
fn a_new_file_is_created_and_leaves_nothing_else_behind() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("new.py");
    save_file(&path, b"print(1)\r\n", false).unwrap();
    assert_eq!(fs::read(&path).unwrap(), b"print(1)\r\n");
    assert_eq!(names_in(&dir), ["new.py"]);
}

#[test]
fn a_read_only_file_opens_but_is_not_replaced() {
    let (dir, path) = file_with(b"original");
    set_readonly(&path, true);
    assert_eq!(open_file(&path).unwrap().text, b"original");

    let error = save_file(&path, b"changed", false).unwrap_err();

    assert!(error.0.contains("read-only"), "{}", error.0);
    assert_eq!(fs::read(&path).unwrap(), b"original");
    assert_eq!(names_in(&dir), ["note.txt"]);
    set_readonly(&path, false);
}

#[test]
fn saving_into_a_missing_folder_fails_without_creating_it() {
    let dir = tempfile::tempdir().unwrap();
    let folder = dir.path().join("gone");
    let error = save_file(&folder.join("a.txt"), b"text", false).unwrap_err();
    assert!(error.0.contains("folder"), "{}", error.0);
    assert!(!folder.exists());
}

#[test]
fn a_file_that_does_not_exist_yet_is_recognised_once_it_does() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("new.txt");
    let before = identify(&path);
    save_file(&path, b"", false).unwrap();
    assert_eq!(identify(&path), before);
    assert_ne!(identify(&dir.path().join("other.txt")), before);
}

#[cfg(windows)]
mod windows {
    use super::*;
    use std::fs::OpenOptions;
    use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
    use std::process::Command;
    use std::thread;
    use std::time::Duration;

    #[test]
    fn a_short_lock_by_another_program_is_waited_out() {
        let (_dir, path) = file_with(b"original");
        let lock = OpenOptions::new().read(true).share_mode(0).open(&path).unwrap();
        let other_program = thread::spawn(move || {
            thread::sleep(Duration::from_millis(100));
            drop(lock);
        });
        save_file(&path, b"changed", false).unwrap();
        other_program.join().unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"changed");
    }

    #[test]
    fn a_lasting_lock_fails_and_leaves_the_original_whole() {
        let (dir, path) = file_with(b"original");
        let lock = OpenOptions::new().read(true).share_mode(0).open(&path).unwrap();
        let error = save_file(&path, b"changed", false).unwrap_err();
        assert!(error.0.contains("another program"), "{}", error.0);
        drop(lock);
        assert_eq!(fs::read(&path).unwrap(), b"original");
        assert_eq!(names_in(&dir), ["note.txt"]);
    }

    #[test]
    fn saving_keeps_what_windows_stores_beside_the_text() {
        const HIDDEN: u32 = 2;
        let (_dir, path) = file_with(b"original");
        let stream = PathBuf::from(format!("{}:mark", path.display()));
        fs::write(&stream, b"from elsewhere").unwrap();
        let run = |program: &str, args: &[&str]| {
            assert!(Command::new(program).args(args).arg(&path).status().unwrap().success());
        };
        run("attrib", &["+h"]);
        // Everyone may read this file, which its folder does not say.
        let grant = Command::new("icacls").arg(&path).args(["/grant", "*S-1-1-0:(R)"]).output();
        assert!(grant.unwrap().status.success());
        let permissions = || Command::new("icacls").arg(&path).output().unwrap().stdout;
        let permissions_before = permissions();
        let created = fs::metadata(&path).unwrap().creation_time();

        save_file(&path, b"changed", false).unwrap();

        assert_eq!(fs::read(&path).unwrap(), b"changed");
        assert_eq!(fs::read(&stream).unwrap(), b"from elsewhere");
        let metadata = fs::metadata(&path).unwrap();
        assert_ne!(metadata.file_attributes() & HIDDEN, 0, "no longer hidden");
        assert_eq!(metadata.creation_time(), created);
        assert_eq!(permissions(), permissions_before);
    }

    #[test]
    fn every_way_to_write_a_path_leads_to_the_same_file() {
        let dir = tempfile::tempdir().unwrap();
        let folder = dir.path().join("A long folder name");
        fs::create_dir(&folder).unwrap();
        let path = folder.join("A long file name.txt");
        fs::write(&path, b"").unwrap();
        let plain = path.to_str().unwrap().to_string();
        let mut ways = vec![
            plain.to_uppercase(),
            plain.replace('\\', "/"),
            format!(r"\\?\{plain}"),
            format!(r"{}\..\A long folder name\.\A long file name.txt", folder.display()),
        ];
        let short = Command::new("cmd")
            .args(["/d", "/c", "for", "%I", "in", "(*.txt)", "do", "@echo", "%~sI"])
            .current_dir(&folder)
            .output()
            .unwrap();
        let short = String::from_utf8_lossy(&short.stdout).trim().to_string();
        if short.contains('~') {
            ways.push(short);
        } else {
            eprintln!("SKIPPED: this drive has no short names ({short})");
        }
        for way in ways {
            assert_eq!(identify(way.as_ref()), identify(&path), "{way}");
        }
    }

    /// Windows only allows symbolic links in Developer Mode or as administrator.
    #[test]
    fn saving_through_a_symbolic_link_keeps_the_link() {
        let (dir, target) = file_with(b"original");
        let link = dir.path().join("link.txt");
        if let Err(error) = std::os::windows::fs::symlink_file(&target, &link) {
            eprintln!("SKIPPED: cannot create symbolic links here ({error})");
            return;
        }
        assert_eq!(identify(&link), identify(&target));
        save_file(&link, b"changed", false).unwrap();
        assert!(fs::symlink_metadata(&link).unwrap().file_type().is_symlink());
        assert_eq!(fs::read(&target).unwrap(), b"changed");
    }
}
