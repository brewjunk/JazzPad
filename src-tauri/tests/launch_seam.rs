//! Which files a launch asks for, and that none of them is lost.

use jazzpad_lib::launch::{files_in, WaitingFiles};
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
