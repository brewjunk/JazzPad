//! Makes JazzPad the default for its file types, as far as Windows lets a program do that.
//!
//! Windows protects a type once the user has chosen a program for it: only its own settings can
//! change that. Every other type follows the user's `Software\Classes`, where a program may
//! put itself. The installer registers the types, and its uninstaller undoes what happens here.

use crate::files::FileError;
use serde::Serialize;

#[derive(Debug, PartialEq, Serialize)]
pub struct Defaults {
    /// How many file types JazzPad is meant for.
    pub total: usize,
    /// Those that still open with another program.
    pub left: Vec<String>,
}

#[cfg(windows)]
pub fn make_default() -> Result<Defaults, FileError> {
    make_default_for(r"Software\JazzPad")
}

#[cfg(not(windows))]
pub fn make_default() -> Result<Defaults, FileError> {
    Err("Only Windows can do this.".into())
}

/// `app` is the key that the installer made for the app.
#[cfg(windows)]
pub fn make_default_for(app: &str) -> Result<Defaults, FileError> {
    use windows_sys::Win32::UI::Shell::{SHChangeNotify, SHCNE_ASSOCCHANGED, SHCNF_IDLIST};
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};

    let failed = |error: std::io::Error| FileError(error.to_string());
    let user = RegKey::predef(HKEY_CURRENT_USER);
    let types: Vec<(String, String)> = user
        .open_subkey(format!(r"{app}\Capabilities\FileAssociations"))
        .map_err(|_| "JazzPad is not installed. Run its installer first.")?
        .enum_values()
        .filter_map(Result::ok)
        .map(|(extension, kind)| (extension, kind.to_string()))
        .collect();
    let (earlier, _) = user.create_subkey(format!(r"{app}\Earlier")).map_err(failed)?;
    for (extension, kind) in &types {
        if is_chosen(&user, extension) {
            continue;
        }
        let (class, _) = user.create_subkey(format!(r"Software\Classes\{extension}")).map_err(failed)?;
        let before: String = class.get_value("").unwrap_or_default();
        if before == *kind {
            continue;
        }
        // The uninstaller puts it back.
        earlier.set_value(extension, &before).map_err(failed)?;
        class.set_value("", kind).map_err(failed)?;
    }
    // SAFETY: this event takes no items. Explorer reads types and icons again.
    unsafe {
        SHChangeNotify(SHCNE_ASSOCCHANGED as i32, SHCNF_IDLIST, std::ptr::null(), std::ptr::null())
    };
    let mut left: Vec<String> = types
        .iter()
        .filter(|(extension, kind)| kind_of(extension).as_deref() != Some(kind))
        .map(|(extension, _)| extension.clone())
        .collect();
    left.sort();
    Ok(Defaults { total: types.len(), left })
}

/// Whether the user has chosen a program for the type. Newer versions of Windows use the second key.
#[cfg(windows)]
fn is_chosen(user: &winreg::RegKey, extension: &str) -> bool {
    ["UserChoice", "UserChoiceLatest"].iter().any(|choice| {
        user.open_subkey(format!(
            r"Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\{extension}\{choice}"
        ))
        .is_ok()
    })
}

/// What Windows takes a file with this extension for, after weighing up everything.
#[cfg(windows)]
fn kind_of(extension: &str) -> Option<String> {
    use windows_sys::Win32::UI::Shell::{AssocQueryStringW, ASSOCSTR_PROGID};

    let extension: Vec<u16> = extension.encode_utf16().chain([0]).collect();
    let mut kind = [0u16; 256];
    let mut length = kind.len() as u32;
    // SAFETY: the extension ends with a zero, and `length` is the size of the buffer.
    let result = unsafe {
        AssocQueryStringW(
            0,
            ASSOCSTR_PROGID,
            extension.as_ptr(),
            std::ptr::null(),
            kind.as_mut_ptr(),
            &mut length,
        )
    };
    // The length counts the zero at the end.
    (result == 0).then(|| String::from_utf16_lossy(&kind[..(length as usize).saturating_sub(1)]))
}
