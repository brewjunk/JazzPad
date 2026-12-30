//! Recovery copies on a real disk, in a folder that stands for JazzPad's own.

use jazzpad_lib::recovery::{discard, list, load, store, Copies};
use std::fs;
use std::path::Path;

fn frame(id: &str, path: Option<&str>, text: &str) -> Vec<u8> {
    let path = serde_json::to_string(&path).unwrap();
    let length = text.len();
    let header = format!(
        r#"{{"id":"{id}","path":{path},"encoding":"windows-1252","bom":false,"seen":null,"length":{length}}}"#
    );
    [&(header.len() as u32).to_le_bytes(), header.as_bytes(), text.as_bytes()].concat()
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
    store(data.path(), &frame("b", None, "old")).unwrap();
    store(data.path(), &frame("b", None, "new \u{e9}\r\n")).unwrap();
    store(data.path(), &frame("a-1", Some("C:/\u{e9}.txt"), "")).unwrap();

    let copies = list(data.path());
    assert_eq!(ids(&copies), ["a-1", "b"]);
    assert_eq!(copies.usable[0].path.as_deref(), Some("C:/\u{e9}.txt"));
    assert_eq!(load(data.path(), "b").unwrap(), frame("b", None, "new \u{e9}\r\n"));
    assert_eq!(names_in(&data.path().join("recovery")), ["a-1.copy", "b.copy"]);

    discard(data.path(), &["b".to_string(), "unknown".to_string()]).unwrap();
    assert_eq!(ids(&list(data.path())), ["a-1"]);
}

#[test]
fn damaged_copies_are_set_aside_and_reported_once() {
    let data = tempfile::tempdir().unwrap();
    let folder = data.path().join("recovery");
    store(data.path(), &frame("good", None, "text")).unwrap();
    let whole = frame("cut", None, "text");
    fs::write(folder.join("cut.copy"), &whole[..whole.len() - 1]).unwrap();
    fs::write(folder.join("empty.copy"), b"").unwrap();
    fs::write(folder.join("noise.copy"), b"\xFF\xFF\xFF\xFF{}").unwrap();
    fs::write(folder.join("other.copy"), frame("good", None, "text")).unwrap();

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
    assert!(store(data.path(), &frame("../precious", None, "")).is_err());
    assert!(load(data.path(), "../precious").is_err());
    assert!(discard(data.path(), &["../precious".to_string()]).is_err());
    assert_eq!(fs::read(&precious).unwrap(), b"text");
}

#[test]
fn a_copy_that_did_not_arrive_whole_is_not_stored() {
    let data = tempfile::tempdir().unwrap();
    let whole = frame("a", None, "text");
    assert!(store(data.path(), &whole[..whole.len() - 1]).is_err());
    assert_eq!(list(data.path()), Copies::default());
}
