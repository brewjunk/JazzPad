//! Makes JazzPad the default for its file types, as far as Windows lets a program do that.
//!
//! Windows protects a type once the user has chosen a program for it: only its own settings can
//! change that. Every other type follows the user's `Software\Classes`, where a program may
//! put itself. The installer registers the types. The uninstaller of the .exe undoes what happens
//! here by itself, and that of the .msi lets `undo_default` do it.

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

#[cfg(windows)]
pub fn undo_default() -> Result<(), FileError> {
    undo_default_for(r"Software\JazzPad")
}

#[cfg(not(windows))]
pub fn undo_default() -> Result<(), FileError> {
    Err("Only Windows can do this.".into())
}

/// The types and what JazzPad calls them. The .exe installs for one user, the .msi for all.
#[cfg(windows)]
fn registered_types(app: &str) -> Result<Vec<(String, String)>, FileError> {
    use winreg::{enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE}, RegKey};

    let key = [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE]
        .into_iter()
        .find_map(|root| {
            RegKey::predef(root).open_subkey(format!(r"{app}\Capabilities\FileAssociations")).ok()
        })
        .ok_or("JazzPad is not installed. Run its installer first.")?;
    Ok(key
        .enum_values()
        .filter_map(Result::ok)
        .map(|(extension, kind)| (extension, kind.to_string()))
        .collect())
}

/// Explorer reads types and icons again.
#[cfg(windows)]
fn tell_explorer() {
    use windows_sys::Win32::UI::Shell::{SHChangeNotify, SHCNE_ASSOCCHANGED, SHCNF_IDLIST};

    // SAFETY: this event takes no items.
    unsafe {
        SHChangeNotify(SHCNE_ASSOCCHANGED as i32, SHCNF_IDLIST, std::ptr::null(), std::ptr::null())
    };
}

/// `app` is the key that the installer made for the app.
#[cfg(windows)]
pub fn make_default_for(app: &str) -> Result<Defaults, FileError> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};

    let failed = |error: std::io::Error| FileError(error.to_string());
    let user = RegKey::predef(HKEY_CURRENT_USER);
    let types = registered_types(app)?;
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
        // Uninstalling puts it back.
        earlier.set_value(extension, &before).map_err(failed)?;
        class.set_value("", kind).map_err(failed)?;
    }
    tell_explorer();
    let mut left: Vec<String> = types
        .iter()
        .filter(|(extension, kind)| kind_of(extension).as_deref() != Some(kind))
        .map(|(extension, _)| extension.clone())
        .collect();
    left.sort();
    Ok(Defaults { total: types.len(), left })
}

/// Puts back what `make_default_for` replaced, unless something else has taken the type since.
#[cfg(windows)]
pub fn undo_default_for(app: &str) -> Result<(), FileError> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};

    let failed = |error: std::io::Error| FileError(error.to_string());
    let user = RegKey::predef(HKEY_CURRENT_USER);
    let Ok(earlier) = user.open_subkey(format!(r"{app}\Earlier")) else {
        return Ok(());
    };
    for (extension, kind) in registered_types(app)? {
        let Ok(before) = earlier.get_value::<String, _>(&extension) else {
            continue;
        };
        let path = format!(r"Software\Classes\{extension}");
        let (class, _) = user.create_subkey(&path).map_err(failed)?;
        if class.get_value::<String, _>("").is_ok_and(|now| now == kind) {
            if before.is_empty() {
                class.delete_value("").map_err(failed)?;
            } else {
                class.set_value("", &before).map_err(failed)?;
            }
        }
        remove_if_empty(&user, &path);
    }
    user.delete_subkey_all(format!(r"{app}\Earlier")).map_err(failed)?;
    remove_if_empty(&user, app);
    tell_explorer();
    Ok(())
}

/// A key that is empty was most likely made by JazzPad.
#[cfg(windows)]
fn remove_if_empty(user: &winreg::RegKey, path: &str) {
    let is_empty = user
        .open_subkey(path)
        .is_ok_and(|key| key.enum_keys().next().is_none() && key.enum_values().next().is_none());
    if is_empty {
        let _ = user.delete_subkey(path);
    }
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
