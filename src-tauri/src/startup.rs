//! Starting with the computer, if asked: off until it's switched on, and one entry at most,
//! made with each system's own means, no crate.
//!
//! - **Windows**: a value named "Felterra Deskmate" under the user's `Run` key. Rewritten on
//!   every launch while it's on, so an update, a reinstall, or a second install somewhere else
//!   leaves one entry, pointing at the copy that last started; taken away on every launch while
//!   it's off. The `.exe` and `.msi` uninstallers remove it too (`windows/hooks.nsh`,
//!   `windows/startup-cleanup.wxs`), but not when they run as part of an update, and the `.exe`
//!   uninstaller only if it points at the copy being uninstalled. An upgrade by the `.exe`
//!   installer that uninstalls the old copy first can't be told from an uninstall, so the
//!   installer puts the entry back afterwards when `settings.json` has it on.
//! - **macOS**: the system's own login item for the app (`SMAppService`, macOS 13 and later),
//!   which macOS forgets by itself when the app is deleted.
//! - **Linux**: a `.desktop` file in the autostart folder, rewritten and taken away as on
//!   Windows. It names the app as `TryExec`, so if the app is uninstalled, the leftover file
//!   starts nothing.

/// Switches starting with the computer on or off.
pub fn set(app: &tauri::AppHandle, on: bool) -> Result<(), String> {
    system::set(app, on)
}

/// Brings the entry in line with the setting at launch, where the system keeps a path that an
/// update or a move could leave behind. macOS keeps track of the app itself.
pub fn refresh(app: &tauri::AppHandle, on: bool) {
    #[cfg(not(target_os = "macos"))]
    let _ = system::set(app, on);
    // macOS keeps the login item pointing at the app wherever it moves, so there's nothing to
    // refresh when it's on. When it's off, one left from a switch whose saving didn't finish is
    // taken away; asking macOS first, so nothing is done when there's none.
    #[cfg(target_os = "macos")]
    if !on {
        let _ = system::set(app, false);
    }
}

#[cfg(windows)]
mod system {
    use std::ffi::c_void;

    #[link(name = "advapi32")]
    extern "system" {
        fn RegSetKeyValueW(key: *mut c_void, subkey: *const u16, value: *const u16, kind: u32, data: *const c_void, size: u32) -> i32;
        fn RegDeleteKeyValueW(key: *mut c_void, subkey: *const u16, value: *const u16) -> i32;
    }

    /// `HKEY_CURRENT_USER`, which Windows defines as a sign-extended 32-bit number.
    fn current_user() -> *mut c_void {
        0x8000_0001_u32 as i32 as isize as *mut c_void
    }
    const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
    /// The name the entry goes by in Task Manager's list. `windows/hooks.nsh` names it too.
    const NAME: &str = "Felterra Deskmate";
    const TEXT: u32 = 1;
    const SUCCESS: i32 = 0;
    const NOT_FOUND: i32 = 2;

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain([0]).collect()
    }

    pub fn set(_app: &tauri::AppHandle, on: bool) -> Result<(), String> {
        let (run, name) = (wide(RUN), wide(NAME));
        let result = if on {
            let app = std::env::current_exe().map_err(|error| error.to_string())?;
            let command = wide(&format!("\"{}\"", app.display()));
            let size = (command.len() * 2) as u32;
            unsafe { RegSetKeyValueW(current_user(), run.as_ptr(), name.as_ptr(), TEXT, command.as_ptr().cast(), size) }
        } else {
            match unsafe { RegDeleteKeyValueW(current_user(), run.as_ptr(), name.as_ptr()) } {
                NOT_FOUND => SUCCESS,
                result => result,
            }
        };
        if result == SUCCESS { Ok(()) } else { Err(format!("Windows said no ({result})")) }
    }
}

#[cfg(target_os = "macos")]
mod system {
    use std::ffi::{c_char, c_void};
    use std::ptr::null_mut;

    #[link(name = "ServiceManagement", kind = "framework")]
    extern "C" {}

    #[link(name = "objc")]
    extern "C" {
        fn objc_getClass(name: *const c_char) -> *mut c_void;
        fn sel_registerName(name: *const c_char) -> *mut c_void;
        fn objc_msgSend();
    }

    type Send = unsafe extern "C" fn(*mut c_void, *mut c_void) -> *mut c_void;
    type SendForNumber = unsafe extern "C" fn(*mut c_void, *mut c_void) -> isize;
    type SendWithError = unsafe extern "C" fn(*mut c_void, *mut c_void, *mut *mut c_void) -> bool;

    pub fn set(_app: &tauri::AppHandle, on: bool) -> Result<(), String> {
        unsafe {
            let class = objc_getClass(c"SMAppService".as_ptr());
            if class.is_null() {
                return Err("needs macOS 13 or later".into());
            }
            let send: Send = std::mem::transmute(objc_msgSend as unsafe extern "C" fn());
            let send_with_error: SendWithError = std::mem::transmute(objc_msgSend as unsafe extern "C" fn());
            let send_for_number: SendForNumber = std::mem::transmute(objc_msgSend as unsafe extern "C" fn());
            let service = send(class, sel_registerName(c"mainAppService".as_ptr()));
            if service.is_null() {
                return Err("macOS has no login item for this app".into());
            }
            // Switching off what isn't there is done already: SMAppServiceStatus is 0 when it
            // isn't registered, and 3 when macOS can't find it.
            if !on && matches!(send_for_number(service, sel_registerName(c"status".as_ptr())), 0 | 3) {
                return Ok(());
            }
            let action = if on { c"registerAndReturnError:" } else { c"unregisterAndReturnError:" };
            let mut error = null_mut();
            if send_with_error(service, sel_registerName(action.as_ptr()), &mut error) {
                Ok(())
            } else if on {
                Err("macOS didn't add the login item".into())
            } else {
                Err("macOS didn't remove the login item".into())
            }
        }
    }
}

#[cfg(target_os = "linux")]
mod system {
    use std::path::PathBuf;
    use tauri::Manager;

    fn file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
        let folder = app.path().config_dir().map_err(|error| error.to_string())?;
        Ok(folder.join("autostart").join("id.itrium.deskmate.desktop"))
    }

    pub fn set(app: &tauri::AppHandle, on: bool) -> Result<(), String> {
        let file = file(app)?;
        if !on {
            return match std::fs::remove_file(&file) {
                Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error.to_string()),
                _ => Ok(()),
            };
        }
        // An AppImage runs from a temporary mount; the file it came from is what lasts.
        let program = match std::env::var_os("APPIMAGE") {
            Some(image) => PathBuf::from(image),
            None => std::env::current_exe().map_err(|error| error.to_string())?,
        };
        let program = program.display().to_string();
        let quoted = exec_quoted(&program);
        let entry = format!(
            "[Desktop Entry]\nType=Application\nName=Felterra: Deskmate\nComment=Tompel keeps you company at your desk\nExec=\"{quoted}\"\nTryExec={program}\nX-GNOME-Autostart-enabled=true\n"
        );
        if let Some(folder) = file.parent() {
            std::fs::create_dir_all(folder).map_err(|error| error.to_string())?;
        }
        std::fs::write(&file, entry).map_err(|error| error.to_string())
    }

    /// A path as the inside of a quoted `Exec` argument. The Desktop Entry specification escapes
    /// twice: once for quoting (`"`, `` ` ``, `$` and `\` take a backslash), then once more as a
    /// string, which doubles every backslash. `%` starts a field code, so it's doubled too.
    pub fn exec_quoted(path: &str) -> String {
        let mut quoted = String::new();
        for character in path.chars() {
            match character {
                '"' | '`' | '$' => quoted.push_str("\\\\"),
                '\\' => quoted.push_str("\\\\\\"),
                '%' => quoted.push('%'),
                _ => {}
            }
            quoted.push(character);
        }
        quoted
    }

    #[cfg(test)]
    mod tests {
        use super::exec_quoted;

        #[test]
        fn a_path_is_escaped_for_exec() {
            assert_eq!(exec_quoted("/home/a b/Deskmate.AppImage"), "/home/a b/Deskmate.AppImage");
            assert_eq!(exec_quoted(r#"/x/"$`\%"#), r#"/x/\\"\\$\\`\\\\%%"#);
        }
    }
}
