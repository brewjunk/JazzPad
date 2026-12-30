//! Making JazzPad the default app. Windows only lets the user do that, in its own settings.

use crate::files::FileError;

/// JazzPad's page, by the name that the installer registers.
#[cfg(windows)]
const SETTINGS_PAGE: &str = "ms-settings:defaultapps?registeredAppUser=JazzPad";

#[cfg(windows)]
pub fn open_settings() -> Result<(), FileError> {
    use windows_sys::Win32::UI::Shell::ShellExecuteW;

    const SHOW_NORMAL: i32 = 1;
    /// Anything up to this is an error.
    const LAST_ERROR: isize = 32;
    let wide = |text: &str| -> Vec<u16> { text.encode_utf16().chain([0]).collect() };
    let (verb, page) = (wide("open"), wide(SETTINGS_PAGE));
    // SAFETY: both texts end with a zero and outlive the call. The other pointers may be null.
    let result = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            verb.as_ptr(),
            page.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            SHOW_NORMAL,
        )
    };
    if result as isize > LAST_ERROR {
        Ok(())
    } else {
        Err("Windows did not open its settings. Look for Default apps there.".into())
    }
}

#[cfg(not(windows))]
pub fn open_settings() -> Result<(), FileError> {
    Err("Only Windows has this setting.".into())
}
