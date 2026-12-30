//! How file contents travel to and from the window. `src/lib/tauriIpc.test.ts` tests the other side
//! against the same bytes.

use jazzpad_lib::encoding::{Encoding, Format};
use jazzpad_lib::files::OpenedFile;
use jazzpad_lib::transfer::{opened_frame, SaveHeader};
use std::path::Path;

#[test]
fn an_opened_file_travels_as_a_header_and_its_raw_text() {
    let opened = OpenedFile {
        text: "\u{e9}\r\n".to_string(),
        format: Format { encoding: Encoding::Utf16Le, bom: true },
    };
    let frame = b"\x22\0\0\0{\"encoding\":\"utf-16le\",\"bom\":true}\xC3\xA9\r\n";
    assert_eq!(opened_frame(&opened).unwrap(), frame);
}

#[test]
fn a_save_header_carries_any_file_name() {
    let header = "%7B%22path%22%3A%22C%3A%2F%C3%A9.txt%22%2C%22encoding%22%3A%22windows-1252%22\
                  %2C%22bom%22%3Afalse%7D";
    let header = SaveHeader::parse(header.as_bytes()).unwrap();
    assert_eq!(header.path, Path::new("C:/\u{e9}.txt"));
    assert_eq!(header.format, Format { encoding: Encoding::Windows1252, bom: false });
}

#[test]
fn a_damaged_save_header_is_refused() {
    assert!(SaveHeader::parse(b"%7B").is_err());
}
