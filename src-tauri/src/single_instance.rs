//! One Tompel at a time. Opening the app while it's already running doesn't start a second one:
//! it tells the first to show him, and leaves. The two talk only within this computer, never
//! over the network: through a named event on Windows, a socket file on macOS and Linux. Nothing
//! is said but that someone opened the app again.
//!
//! However it's opened, by a click, at sign-in, or from a second install of it somewhere else, all
//! copies find the same one: the name and the folder come from the app's identifier, not from
//! where it's installed.

/// Whether this is the only copy running. If another already is, it has been told to show him,
/// and this one should leave without touching anything, its settings file above all.
pub fn claim(app: &tauri::AppHandle, summoned: impl Fn() + Send + 'static) -> bool {
    #[cfg(windows)]
    {
        let _ = app;
        system::claim("id.itrium.deskmate", summoned)
    }
    #[cfg(unix)]
    {
        use tauri::Manager;
        match app.path().app_local_data_dir() {
            Ok(folder) => system::claim(&folder, summoned),
            // Nowhere to put the socket: carry on alone rather than not at all.
            Err(_) => true,
        }
    }
}

/// Takes the socket file away on the way out, so it's not left behind: only if this copy made it,
/// so one that carried on alone, without the lock, can't take away the running copy's.
pub fn release(app: &tauri::AppHandle) {
    #[cfg(unix)]
    if system::LISTENING.load(std::sync::atomic::Ordering::SeqCst) {
        use tauri::Manager;
        if let Ok(folder) = app.path().app_local_data_dir() {
            let _ = std::fs::remove_file(folder.join(SOCKET));
        }
    }
    #[cfg(windows)]
    let _ = app;
}

#[cfg(unix)]
const SOCKET: &str = "running.sock";
#[cfg(unix)]
const LOCK: &str = "running.lock";

#[cfg(unix)]
mod system {
    use std::fs::File;
    use std::os::fd::AsRawFd;
    use std::os::unix::net::{UnixListener, UnixStream};
    use std::path::Path;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::time::Duration;

    extern "C" {
        fn flock(descriptor: i32, operation: i32) -> i32;
    }
    const EXCLUSIVE: i32 = 2;
    const DONT_WAIT: i32 = 4;

    /// Whether this copy made the socket, and so may take it away.
    pub static LISTENING: AtomicBool = AtomicBool::new(false);

    /// The running copy is whichever holds the lock on `running.lock`. Taking it is all-or-nothing,
    /// so two copies opened at the same moment, at sign-in and by a click say, can't both win, and
    /// the system lets go of it when the copy ends however it ends, so a crash leaves nothing in
    /// the way. The socket beside it is only how the others say they were opened.
    pub fn claim(folder: &Path, summoned: impl Fn() + Send + 'static) -> bool {
        let _ = std::fs::create_dir_all(folder);
        let socket = folder.join(super::SOCKET);
        let Ok(lock) = File::options().create(true).truncate(false).write(true).open(folder.join(super::LOCK)) else {
            // Nowhere to keep a lock: carry on alone rather than not at all.
            return true;
        };
        if unsafe { flock(lock.as_raw_fd(), EXCLUSIVE | DONT_WAIT) } != 0 {
            // Another copy runs. It may be a moment from listening, if it's only just started.
            for _ in 0..20 {
                if UnixStream::connect(&socket).is_ok() {
                    break;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            return false;
        }
        // Held for as long as the app runs.
        std::mem::forget(lock);
        // Whatever socket is there was left by a copy that's gone: this one holds the lock.
        let _ = std::fs::remove_file(&socket);
        let Ok(listener) = UnixListener::bind(&socket) else { return true };
        LISTENING.store(true, Ordering::SeqCst);
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                if stream.is_ok() {
                    summoned();
                }
            }
        });
        true
    }
}

#[cfg(windows)]
mod system {
    use std::ffi::c_void;
    use std::ptr::null;

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateEventW(attributes: *const c_void, manual_reset: i32, initially_set: i32, name: *const u16) -> *mut c_void;
        fn GetLastError() -> u32;
        fn SetEvent(event: *mut c_void) -> i32;
        fn WaitForSingleObject(handle: *mut c_void, milliseconds: u32) -> u32;
    }

    const ACCESS_DENIED: u32 = 5;
    const ALREADY_EXISTS: u32 = 183;
    const FOREVER: u32 = u32::MAX;
    const SIGNALED: u32 = 0;

    pub fn claim(name: &str, summoned: impl Fn() + Send + 'static) -> bool {
        // "Local\" keeps it to this sign-in: someone else signed in on the same computer has
        // their own Tompel.
        let name: Vec<u16> = format!("Local\\{name}").encode_utf16().chain([0]).collect();
        // Resets itself once it's been waited out, so each opening is heard once.
        let event = unsafe { CreateEventW(null(), 0, 0, name.as_ptr()) };
        if event.is_null() {
            // Made by a copy run as administrator, which this one may not touch: it's running all
            // the same, so this one leaves. Anything else, and it carries on alone.
            return unsafe { GetLastError() } != ACCESS_DENIED;
        }
        if unsafe { GetLastError() } == ALREADY_EXISTS {
            unsafe { SetEvent(event) };
            return false;
        }
        // Kept open for as long as the app runs; Windows closes it when the app ends.
        let event = event as usize;
        std::thread::spawn(move || {
            while unsafe { WaitForSingleObject(event as *mut c_void, FOREVER) } == SIGNALED {
                summoned();
            }
        });
        true
    }
}
