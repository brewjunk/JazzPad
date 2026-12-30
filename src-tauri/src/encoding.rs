//! Turns the bytes of a file into text and back, always to exactly the same bytes.

use crate::files::FileError;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum Encoding {
    #[default]
    #[serde(rename = "utf-8")]
    Utf8,
    #[serde(rename = "utf-16le")]
    Utf16Le,
    #[serde(rename = "utf-16be")]
    Utf16Be,
    #[serde(rename = "windows-1252")]
    Windows1252,
}

/// How a text is written to disk. New files have the default: UTF-8 without a byte order mark.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Format {
    pub encoding: Encoding,
    pub bom: bool,
}

const UTF8_BOM: &[u8] = b"\xEF\xBB\xBF";
const UTF16_LE_BOM: &[u8] = b"\xFF\xFE";
const UTF16_BE_BOM: &[u8] = b"\xFE\xFF";

/// The characters of the bytes 0x80 to 0x9F. Windows-1252 leaves five of them undefined. Those
/// become the control character with the same number, as in browsers, so that they are kept.
/// Every other byte is the character with the same number.
const WINDOWS_1252_HIGH: [char; 32] = [
    '\u{20AC}', '\u{81}', '\u{201A}', '\u{192}', '\u{201E}', '\u{2026}', '\u{2020}', '\u{2021}',
    '\u{2C6}', '\u{2030}', '\u{160}', '\u{2039}', '\u{152}', '\u{8D}', '\u{17D}', '\u{8F}',
    '\u{90}', '\u{2018}', '\u{2019}', '\u{201C}', '\u{201D}', '\u{2022}', '\u{2013}', '\u{2014}',
    '\u{2DC}', '\u{2122}', '\u{161}', '\u{203A}', '\u{153}', '\u{9D}', '\u{17E}', '\u{178}',
];

/// Of the characters in a file whose encoding is only a guess, one in this many may be a control
/// character that text does not use.
const TEXT_PER_CONTROL_CHARACTER: usize = 50;

/// The text without its byte order mark, or why the file cannot be opened safely.
pub fn decode(mut bytes: Vec<u8>) -> Result<(String, Format), FileError> {
    let (text, encoding, bom) = if bytes.starts_with(UTF8_BOM) {
        bytes.drain(..UTF8_BOM.len());
        let text = String::from_utf8(bytes).map_err(|_| damaged("UTF-8"))?;
        (text, Encoding::Utf8, true)
    } else if let Some(units) = bytes.strip_prefix(UTF16_LE_BOM) {
        let text = decode_utf16(units, u16::from_le_bytes).ok_or_else(|| damaged("UTF-16"))?;
        (text, Encoding::Utf16Le, true)
    } else if let Some(units) = bytes.strip_prefix(UTF16_BE_BOM) {
        let text = decode_utf16(units, u16::from_be_bytes).ok_or_else(|| damaged("UTF-16"))?;
        (text, Encoding::Utf16Be, true)
    } else if bytes.contains(&0) {
        let (text, encoding) = decode_utf16_without_bom(&bytes).ok_or_else(binary)?;
        (text, encoding, false)
    } else {
        match String::from_utf8(bytes) {
            Ok(text) => (text, Encoding::Utf8, false),
            Err(error) => {
                let text: String = error.as_bytes().iter().map(|&byte| from_windows_1252(byte)).collect();
                if !looks_like_text(&text) {
                    return Err(binary());
                }
                (text, Encoding::Windows1252, false)
            }
        }
    };
    if text.contains('\0') {
        return Err(binary());
    }
    Ok((text, Format { encoding, bom }))
}

/// The bytes to write, or the first character that the encoding does not have.
pub fn encode(text: &str, format: Format) -> Result<Vec<u8>, char> {
    let bom = |mark: &[u8]| if format.bom { mark.to_vec() } else { Vec::new() };
    let utf16 = |mark, to_bytes: fn(u16) -> [u8; 2]| {
        let mut bytes = bom(mark);
        bytes.extend(text.encode_utf16().flat_map(to_bytes));
        bytes
    };
    Ok(match format.encoding {
        Encoding::Utf8 => {
            let mut bytes = bom(UTF8_BOM);
            bytes.extend_from_slice(text.as_bytes());
            bytes
        }
        Encoding::Utf16Le => utf16(UTF16_LE_BOM, u16::to_le_bytes),
        Encoding::Utf16Be => utf16(UTF16_BE_BOM, u16::to_be_bytes),
        Encoding::Windows1252 => text
            .chars()
            .map(|character| to_windows_1252(character).ok_or(character))
            .collect::<Result<_, _>>()?,
    })
}

/// `None` for an odd byte at the end or half a surrogate pair, which text cannot hold.
fn decode_utf16(bytes: &[u8], from_bytes: fn([u8; 2]) -> u16) -> Option<String> {
    let (units, []) = bytes.as_chunks::<2>() else {
        return None;
    };
    char::decode_utf16(units.iter().map(|&unit| from_bytes(unit)))
        .collect::<Result<_, _>>()
        .ok()
}

/// Of text in Latin letters, at least half of the characters have a zero as their high byte, and
/// none has one as its low byte. Anything less clear could be binary.
fn decode_utf16_without_bom(bytes: &[u8]) -> Option<(String, Encoding)> {
    let zeros_from = |start: usize| bytes.iter().skip(start).step_by(2).filter(|&&byte| byte == 0).count();
    let half = bytes.len().div_ceil(4);
    let (text, encoding) = match (zeros_from(0), zeros_from(1)) {
        (0, high) if high >= half => (decode_utf16(bytes, u16::from_le_bytes)?, Encoding::Utf16Le),
        (high, 0) if high >= half => (decode_utf16(bytes, u16::from_be_bytes)?, Encoding::Utf16Be),
        _ => return None,
    };
    looks_like_text(&text).then_some((text, encoding))
}

/// Tabs, line breaks, page breaks and the escape characters of terminal colours are normal in text.
/// Other control characters are rare in it, but common in binary data.
fn looks_like_text(text: &str) -> bool {
    let odd = text
        .bytes()
        .filter(|byte| matches!(byte, 0..=6 | 0x0E..=0x19 | 0x1C..=0x1F | 0x7F))
        .count();
    odd * TEXT_PER_CONTROL_CHARACTER <= text.len()
}

fn from_windows_1252(byte: u8) -> char {
    match byte {
        0x80..=0x9F => WINDOWS_1252_HIGH[usize::from(byte - 0x80)],
        _ => char::from(byte),
    }
}

fn to_windows_1252(character: char) -> Option<u8> {
    match character {
        '\0'..='\x7F' | '\u{A0}'..='\u{FF}' => u8::try_from(character).ok(),
        _ => (0x80..=0x9F).find(|&byte| from_windows_1252(byte) == character),
    }
}

fn binary() -> FileError {
    "This is a binary file, not text. Opening and saving it as text would damage it.".into()
}

fn damaged(encoding: &str) -> FileError {
    FileError(format!(
        "This file is marked as {encoding}, but parts of it are not valid {encoding}. \
         JazzPad could not save it again without damaging it."
    ))
}
