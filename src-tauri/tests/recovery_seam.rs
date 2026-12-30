//! Recovery copies on a real disk, in a folder that stands for JazzPad's own.

use jazzpad_lib::encoding::{Encoding, Format};
use jazzpad_lib::files::FileError;
use jazzpad_lib::recovery::{
    append, discard, finish, list, load, Copies, CopyHeader, PartHeader,
};
use std::fs;
use std::path::Path;

fn header(id: &str, path: Option<&str>, text: &str) -> CopyHeader {
    CopyHeader {
        id: id.to_string(),
        path: path.map(str::to_string),
        format: Format { encoding: Encoding::Windows1252, bom: false },
        seen: None,
        length: text.len(),
    }
}

/// Hands the text over in parts of 3 bytes.
fn store(data: &Path, id: &str, path: Option<&str>, text: &str) -> Result<(), FileError> {
    let mut offset = 0;
    append(data, &PartHeader { id: id.to_string(), offset }, b"")?;
    for part in text.as_bytes().chunks(3) {
        append(data, &PartHeader { id: id.to_string(), offset }, part)?;
        offset += part.len() as u64;
    }
    finish(data, &header(id, path, text))
}

fn ids(copies: &Copies) -> Vec<&str> {
    copies.usable.iter().map(|copy| copy.id.as_str()).collect()
}

fn names_in(folder: &Path) -> Vec<String> {
    let entries = fs::read_dir(folder).unwrap();
    let mut names: Vec<String> =
        entries.map(|entry| entry.unwrap().file_name().into_string().unwrap()).collect();
    names.sort();
    names
}

#[test]
fn copies_are_found_again_until_they_are_discarded() {
    let data = tempfile::tempdir().unwrap();
    assert_eq!(list(data.path()), Copies::default());
    store(data.path(), "b", None, "old").unwrap();
    store(data.path(), "b", None, "new \u{e9}\r\n").unwrap();
    store(data.path(), "a-1", Some("C:/\u{e9}.txt"), "").unwrap();

    let copies = list(data.path());
    assert_eq!(ids(&copies), ["a-1", "b"]);
    assert_eq!(copies.usable[0].path.as_deref(), Some("C:/\u{e9}.txt"));
    assert_eq!(load(data.path(), "b").unwrap(), "new \u{e9}\r\n".as_bytes());
    assert_eq!(names_in(&data.path().join("recovery")), ["a-1.copy", "b.copy"]);

    discard(data.path(), &["b".to_string(), "unknown".to_string()]).unwrap();
    assert_eq!(ids(&list(data.path())), ["a-1"]);
}

#[test]
fn damaged_copies_are_set_aside_and_reported_once() {
    let data = tempfile::tempdir().unwrap();
    let folder = data.path().join("recovery");
    store(data.path(), "good", None, "text").unwrap();
    let whole = fs::read(folder.join("good.copy")).unwrap();
    fs::write(folder.join("cut.copy"), &whole[1..]).unwrap();
    fs::write(folder.join("empty.copy"), b"").unwrap();
    fs::write(folder.join("noise.copy"), b"{}\xFF\xFF\xFF\xFF").unwrap();
    fs::write(folder.join("other.copy"), &whole).unwrap();

    let copies = list(data.path());
    assert_eq!(ids(&copies), ["good"]);
    assert_eq!(copies.damaged.len(), 4);
    assert_eq!(list(data.path()).damaged.len(), 0);
    assert_eq!(
        names_in(&folder),
        ["cut.damaged", "empty.damaged", "good.copy", "noise.damaged", "other.damaged"]
    );
}

#[test]
fn an_id_cannot_lead_out_of_the_folder() {
    let data = tempfile::tempdir().unwrap();
    let precious = data.path().join("precious.copy");
    fs::write(&precious, "text").unwrap();
    assert!(store(data.path(), "../precious", None, "").is_err());
    assert!(load(data.path(), "../precious").is_err());
    assert!(discard(data.path(), &["../precious".to_string()]).is_err());
    assert_eq!(fs::read(&precious).unwrap(), b"text");
}

#[test]
fn a_copy_that_did_not_arrive_whole_leaves_the_earlier_one() {
    let data = tempfile::tempdir().unwrap();
    store(data.path(), "a", None, "earlier").unwrap();
    let part = |offset| PartHeader { id: "a".to_string(), offset };
    append(data.path(), &part(0), b"lat").unwrap();
    assert!(append(data.path(), &part(4), b"r").is_err());
    assert!(finish(data.path(), &header("a", None, "later")).is_err());

    assert_eq!(ids(&list(data.path())), ["a"]);
    assert_eq!(load(data.path(), "a").unwrap(), b"earlier");
    assert_eq!(names_in(&data.path().join("recovery")), ["a.copy"]);
}
