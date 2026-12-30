//! What JazzPad opens in other programs: Windows settings and its own web pages.

use crate::files::FileError;
use serde::Deserialize;

/// Only Windows' own settings can make an app the default. The installer registers this name.
const DEFAULT_APPS: &str = "ms-settings:defaultapps?registeredAppUser=JazzPad";

/// The window names a page instead of giving an address, so that it cannot open anything else.
#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WebPage {
    Repository,
    Issues,
}

pub fn open_default_apps() -> Result<(), FileError> {
    open(DEFAULT_APPS, "Windows did not open its settings. Look for Default apps there.")
}

pub fn open_web_page(page: WebPage) -> Result<(), FileError> {
    let address = match page {
        WebPage::Repository => "https://github.com/brewjunk/JazzPad",
        WebPage::Issues => "https://github.com/brewjunk/JazzPad/issues",
    };
    open(address, &format!("Windows did not open the browser. The address is {address}"))
}

#[cfg(windows)]
fn open(address: &str, failure: &str) -> Result<(), FileError> {
    use windows_sys::Win32::UI::Shell::ShellExecuteW;

    const SHOW_NORMAL: i32 = 1;
    /// Anything up to this is an error.
    const LAST_ERROR: isize = 32;
    let wide = |text: &str| -> Vec<u16> { text.encode_utf16().chain([0]).collect() };
    let (verb, address) = (wide("open"), wide(address));
    // SAFETY: both texts end with a zero and outlive the call. The other pointers may be null.
    let result = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            verb.as_ptr(),
            address.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            SHOW_NORMAL,
        )
    };
    if result as isize > LAST_ERROR {
        Ok(())
    } else {
        Err(failure.into())
    }
}

#[cfg(not(windows))]
fn open(_address: &str, _failure: &str) -> Result<(), FileError> {
    Err("Only Windows can do this.".into())
}
