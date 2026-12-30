//! The file engine, tested on real files. Expected bytes are written out by hand.

use jazzpad_lib::encoding::{Encoding, Format};
use jazzpad_lib::files::{identify, open_file, save_file, FileError, SaveOutcome, LARGEST_MB};
use jazzpad_lib::version::{check, Check};
use std::fs;
use std::path::{Path, PathBuf};
use tempfile::TempDir;

fn file_with(bytes: &[u8]) -> (TempDir, PathBuf) {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("note.txt");
    fs::write(&path, bytes).unwrap();
    (dir, path)
}

/// Saves whatever is on disk now, and answers with the character that does not fit.
fn save(path: &Path, text: &str, format: Format) -> Result<Option<char>, FileError> {
    match save_file(path, text, format, None)? {
        SaveOutcome::Saved { .. } => Ok(None),
        SaveOutcome::Misfit { character } => Ok(Some(character)),
        SaveOutcome::Changed => panic!("nobody asked"),
    }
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
    let every_byte_but_zero: Vec<u8> = (0..20).flat_map(|_| b'A'..=b'z').chain(1..=255).collect();
    let samples: [&[u8]; 17] = [
        b"",
        b"one\r\ntwo\nthree\rfour  \r\n\r\n",
        b"no final newline\t ",
        "caf\u{e9} \u{1f408} \u{2028}\r\n".as_bytes(),
        b"\xEF\xBB\xBFwith a BOM\r\n",
        b"\xEF\xBB\xBF\xEF\xBB\xBFtwo BOMs",
        b"\xEF\xBB\xBFmixed\r\nline\nendings\rno final one",
        b"\xEF\xBB\xBF",
        // UTF-16, little and big endian: with and without a byte order mark.
        b"\xFF\xFEa\0\r\0\n\0\xE9\0\n\0\x3D\xD8\x08\xDC\r\0b\0",
        b"\xFE\xFF\0a\0\r\0\n\0\xE9\0\n\xD8\x3D\xDC\x08\0\r\0b",
        b"a\0\r\0\n\0\xE9\0\n\0\xAC\x20\r\0b\0",
        b"\0a\0\r\0\n\0\xE9\0\n\x20\xAC\0\r\0b",
        b"\xFF\xFE",
        b"\xFE\xFF",
        // Windows-1252, also with the bytes it leaves undefined.
        b"caf\xE9 \x80\r\none\ntwo\rthree",
        b"\x81 \x8D \x8F \x90 \x9D",
        &every_byte_but_zero,
    ];
    for bytes in samples {
        let (_dir, path) = file_with(bytes);
        let opened = open_file(&path).unwrap();
        assert_eq!(save(&path, &opened.text, opened.format).unwrap(), None);
        assert_eq!(fs::read(&path).unwrap(), bytes);
    }
}

#[test]
fn the_byte_order_mark_is_not_part_of_the_text() {
    let (_dir, path) = file_with(b"\xEF\xBB\xBFhello");
    let opened = open_file(&path).unwrap();
    assert_eq!(opened.text, "hello");
    assert!(opened.format.bom);
}

#[test]
fn every_encoding_opens_with_the_right_text_and_is_kept_after_an_edit() {
    use Encoding::*;
    /// The bytes, their text, encoding and byte order mark, and the bytes with a euro sign added.
    type Sample = (&'static [u8], &'static str, Encoding, bool, &'static [u8]);
    let samples: [Sample; 7] = [
        (b"\xC3\xA9\n", "\u{e9}\n", Utf8, false, b"\xC3\xA9\n\xE2\x82\xAC"),
        (b"\xEF\xBB\xBF\xC3\xA9\n", "\u{e9}\n", Utf8, true, b"\xEF\xBB\xBF\xC3\xA9\n\xE2\x82\xAC"),
        (b"\xFF\xFE\xE9\0\n\0", "\u{e9}\n", Utf16Le, true, b"\xFF\xFE\xE9\0\n\0\xAC\x20"),
        (b"\xFE\xFF\0\xE9\0\n", "\u{e9}\n", Utf16Be, true, b"\xFE\xFF\0\xE9\0\n\x20\xAC"),
        (b"\xE9\0\n\0", "\u{e9}\n", Utf16Le, false, b"\xE9\0\n\0\xAC\x20"),
        (b"\0\xE9\0\n", "\u{e9}\n", Utf16Be, false, b"\0\xE9\0\n\x20\xAC"),
        (b"\xE9\x93x\x94\n", "\u{e9}\u{201C}x\u{201D}\n", Windows1252, false, b"\xE9\x93x\x94\n\x80"),
    ];
    for (bytes, text, encoding, bom, edited) in samples {
        let (_dir, path) = file_with(bytes);
        let opened = open_file(&path).unwrap();
        assert_eq!(opened.text, text);
        assert_eq!(opened.format, Format { encoding, bom });
        let euro = format!("{text}\u{20AC}");
        assert_eq!(save(&path, &euro, opened.format).unwrap(), None);
        assert_eq!(fs::read(&path).unwrap(), edited, "{encoding:?}, {bom}");
    }
}

#[test]
fn a_character_that_does_not_fit_is_reported_and_the_file_left_alone() {
    let (dir, path) = file_with(b"caf\xE9");
    let format = open_file(&path).unwrap().format;
    // The last one is what the byte 0x80 would be if it were not the euro sign.
    for (text, misfit) in [("a\u{2192}\u{1f408}", '\u{2192}'), ("\u{80}", '\u{80}')] {
        assert_eq!(save(&path, text, format).unwrap(), Some(misfit));
        assert_eq!(fs::read(&path).unwrap(), b"caf\xE9");
    }
    assert_eq!(names_in(&dir), ["note.txt"]);
}

#[test]
fn binary_files_are_refused_with_a_reason() {
    let samples: [&[u8]; 8] = [
        b"\x89PNG\r\n\x1A\n\0\0\0\rIHDR\0\0\x01\0\0\0\x01\0\x08\x06\0\0\0",
        b"MZ\x90\0\x03\0\0\0\x04\0\0\0\xFF\xFF\0\0\xB8\0\0\0",
        b"mostly text with one \0 in it",
        // Compressed data without a zero byte.
        b"\x1F\x8B\x08\x08\xE2\x15\x03\x9C\xCB\x48\xCD\xC9\x01\x05\x86\xA6\x10\x36",
        // Small numbers of 16 bits, which have zeros where UTF-16 would.
        b"\x01\0\x02\0\x03\0\x04\0\x05\0\x06\0",
        // UTF-16 without a byte order mark, but with too few zeros to be sure.
        b"\x2D\x4E\x87\x65\x57\x5B\x26\x7B\n\0",
        // UTF-32 with its byte order mark.
        b"\xFF\xFE\0\0a\0\0\0",
        b"\xFF\xFEa\0\0\0b\0",
    ];
    for bytes in samples {
        let (_dir, path) = file_with(bytes);
        let error = open_file(&path).unwrap_err();
        assert!(error.0.contains("binary"), "{bytes:?}: {}", error.0);
    }
}

#[test]
fn files_that_could_not_be_written_back_the_same_are_refused_with_a_reason() {
    let samples: [(&[u8], &str); 4] = [
        (b"\xEF\xBB\xBFcaf\xE9", "UTF-8"),
        (b"\xFF\xFEa\0b", "UTF-16"),
        (b"\xFF\xFEa\0\x3D\xD8b\0", "UTF-16"),
        (b"\xFE\xFF\0a\xDC\x08\0b", "UTF-16"),
    ];
    for (bytes, encoding) in samples {
        let (_dir, path) = file_with(bytes);
        let error = open_file(&path).unwrap_err();
        assert!(error.0.contains(encoding), "{}", error.0);
        assert!(error.0.contains("damaging"), "{}", error.0);
    }
}

#[test]
fn a_log_with_terminal_colours_is_text() {
    for text in [&b"\x1B[31merror\x1B[0m\r\n"[..], b"\x1B[31mcaf\xE9\x1B[0m\x08\x07\x0C\r\n"] {
        let (_dir, path) = file_with(text);
        assert!(open_file(&path).unwrap().text.starts_with("\x1B[31m"));
    }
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
fn only_changes_by_other_programs_count_as_changes() {
    let (_dir, path) = file_with(b"one");
    let opened = open_file(&path).unwrap();
    assert_eq!(check(&path, &opened.version), Check::Same { version: opened.version.clone() });

    let saved = save_file(&path, "two", opened.format, Some(&opened.version)).unwrap();
    let SaveOutcome::Saved { version } = saved else { panic!("not saved") };
    // Exactly the same, so the file did not even have to be read.
    assert_eq!(check(&path, &version), Check::Same { version: version.clone() });

    // The same contents again are no change, though the time is another.
    std::thread::sleep(std::time::Duration::from_millis(20));
    fs::write(&path, "two").unwrap();
    let Check::Same { version: newer } = check(&path, &version) else { panic!("changed") };
    assert_ne!(newer, version);

    // Of the same length, so the contents decide.
    std::thread::sleep(std::time::Duration::from_millis(20));
    fs::write(&path, "owt").unwrap();
    let Check::Changed { version: other } = check(&path, &newer) else { panic!("not changed") };
    assert_eq!(check(&path, &other), Check::Same { version: other.clone() });

    fs::remove_file(&path).unwrap();
    assert_eq!(check(&path, &other), Check::Missing);
}

#[test]
fn a_version_that_was_not_seen_is_not_replaced() {
    let (dir, path) = file_with(b"one");
    let opened = open_file(&path).unwrap();
    let modified = fs::metadata(&path).unwrap().modified().unwrap();
    fs::write(&path, "two").unwrap();
    // Even if the time and length say that nothing happened.
    fs::File::options().write(true).open(&path).unwrap().set_modified(modified).unwrap();
    let outcome = save_file(&path, "mine", opened.format, Some(&opened.version)).unwrap();
    assert_eq!(outcome, SaveOutcome::Changed);
    assert_eq!(fs::read(&path).unwrap(), b"two");
    assert_eq!(names_in(&dir), ["note.txt"]);

    // A file that is gone hides nothing.
    fs::remove_file(&path).unwrap();
    let outcome = save_file(&path, "mine", opened.format, Some(&opened.version)).unwrap();
    assert!(matches!(outcome, SaveOutcome::Saved { .. }));
    assert_eq!(fs::read(&path).unwrap(), b"mine");
}

#[test]
fn a_file_above_the_limit_is_refused_without_reading_it() {
    let (_dir, path) = file_with(b"a");
    let version = open_file(&path).unwrap().version;
    fs::File::options().write(true).open(&path).unwrap().set_len(LARGEST_MB * 1024 * 1024 + 1).unwrap();
    let error = open_file(&path).unwrap_err();
    let expected = "This file has 101 MB. JazzPad opens files of up to 100 MB.";
    assert_eq!(error.0, expected);
    let Check::Changed { version } = check(&path, &version) else { panic!("not changed") };
    assert_eq!(check(&path, &version), Check::Same { version: version.clone() });
}

#[test]
fn a_new_file_is_created_and_leaves_nothing_else_behind() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("new.py");
    save(&path, "print(1)\r\n", Format::default()).unwrap();
    assert_eq!(fs::read(&path).unwrap(), b"print(1)\r\n");
    assert_eq!(names_in(&dir), ["new.py"]);
}

#[test]
fn a_read_only_file_opens_but_is_not_replaced() {
    let (dir, path) = file_with(b"original");
    set_readonly(&path, true);
    assert_eq!(open_file(&path).unwrap().text, "original");

    let error = save(&path, "changed", Format::default()).unwrap_err();

    assert!(error.0.contains("read-only"), "{}", error.0);
    assert_eq!(fs::read(&path).unwrap(), b"original");
    assert_eq!(names_in(&dir), ["note.txt"]);
    set_readonly(&path, false);
}

#[test]
fn saving_into_a_missing_folder_fails_without_creating_it() {
    let dir = tempfile::tempdir().unwrap();
    let folder = dir.path().join("gone");
    let error = save(&folder.join("a.txt"), "text", Format::default()).unwrap_err();
    assert!(error.0.contains("folder"), "{}", error.0);
    assert!(!folder.exists());
}

#[test]
fn a_file_that_does_not_exist_yet_is_recognised_once_it_does() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("new.txt");
    let before = identify(&path);
    save(&path, "", Format::default()).unwrap();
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
        save(&path, "changed", Format::default()).unwrap();
        other_program.join().unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"changed");
    }

    #[test]
    fn a_lasting_lock_fails_and_leaves_the_original_whole() {
        let (dir, path) = file_with(b"original");
        let lock = OpenOptions::new().read(true).share_mode(0).open(&path).unwrap();
        let error = save(&path, "changed", Format::default()).unwrap_err();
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

        save(&path, "changed", Format::default()).unwrap();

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
        save(&link, "changed", Format::default()).unwrap();
        assert!(fs::symlink_metadata(&link).unwrap().file_type().is_symlink());
        assert_eq!(fs::read(&target).unwrap(), b"changed");
    }
}
