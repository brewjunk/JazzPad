//! Which files a launch asks for, and that none of them is lost.

use jazzpad_lib::files::remove_empty_file;
use jazzpad_lib::launch::{create_new_file, files_in, new_file_in, WaitingFiles, undoes_default};
use std::path::{Path, PathBuf};

#[test]
fn files_on_the_command_line_are_found_from_the_folder_it_ran_in() {
    let folder = std::env::temp_dir();
    let absolute = folder.join("else where").join("a b.txt");
    let args = ["jazzpad.exe", absolute.to_str().unwrap(), "", "b.py", "-c.txt"].map(String::from);
    let expected = [absolute, folder.join("b.py"), folder.join("-c.txt")];
    assert_eq!(files_in(&args, &folder), expected);
}

#[test]
fn a_launch_without_files_asks_for_none() {
    assert!(files_in(&["jazzpad.exe".to_string()], Path::new("C:/")).is_empty());
    assert!(files_in(&[], Path::new("C:/")).is_empty());
}

#[test]
fn files_wait_until_they_are_taken_once() {
    let waiting = WaitingFiles::default();
    waiting.add(vec![PathBuf::from("a"), PathBuf::from("b")]);
    waiting.add(vec![PathBuf::from("c")]);
    assert_eq!(waiting.take(), ["a", "b", "c"].map(PathBuf::from));
    assert!(waiting.take().is_empty());
}

#[test]
fn a_new_file_from_explorer_is_empty_and_untitled_and_replaces_nothing() {
    let folder = tempfile::tempdir().unwrap();
    let suggested = folder.path().join("New JazzPad File.jazzpad");
    let args = ["jazzpad.exe", "--new", suggested.to_str().unwrap()].map(String::from);
    assert_eq!(new_file_in(&args), Some(suggested.as_path()));
    assert_eq!(new_file_in(&args[..2]), None);

    let first = create_new_file(&suggested).unwrap();
    assert_eq!(first, folder.path().join("Untitled"));
    std::fs::write(&first, "text").unwrap();
    let second = create_new_file(&suggested).unwrap();
    assert_eq!(second, folder.path().join("Untitled (2)"));
    assert_eq!(std::fs::read(&second).unwrap(), b"");
    assert_eq!(std::fs::read(&first).unwrap(), b"text");
    // Only an empty one may go when its text gets a name.
    remove_empty_file(&first).unwrap();
    remove_empty_file(&second).unwrap();
    assert!(first.exists() && !second.exists());
    assert!(create_new_file(&folder.path().join("missing").join("a.jazzpad")).is_err());
}

#[test]
fn only_the_exact_flag_undoes_the_default() {
    let launch = |args: &[&str]| undoes_default(&args.iter().map(|arg| arg.to_string()).collect::<Vec<_>>());
    assert!(launch(&["jazzpad.exe", "--undo-default"]));
    assert!(!launch(&["jazzpad.exe"]));
    assert!(!launch(&["jazzpad.exe", "a.txt"]));
    assert!(!launch(&["jazzpad.exe", "--undo-default", "a.txt"]));
}
