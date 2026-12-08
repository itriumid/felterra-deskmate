//! Noticing that you typed or clicked, and nothing more.
//!
//! This is the only part of Deskmate that sees your keyboard and mouse, so it's kept small and
//! has no dependencies: each system's listener calls that system's own interface directly. What
//! leaves this module is an `Activity`, which says *that* a key went down or a button was
//! clicked, never which key or button, or where. No key is ever stored, logged or compared, and
//! nothing in this app can reach the network.
//!
//! - macOS: a listen-only event tap, which needs Input Monitoring permission.
//! - Windows: low-level keyboard and mouse hooks.
//! - Linux: the kernel's input devices, which needs membership of the `input` group. It works the
//!   same under X11 and Wayland.

use serde::Serialize;
use std::sync::mpsc::{channel, Sender};
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Emitter};

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "windows")]
mod windows;

#[cfg(target_os = "linux")]
use linux as system;
#[cfg(target_os = "macos")]
use macos as system;
#[cfg(target_os = "windows")]
use windows as system;

/// Something you did, with nothing about what exactly.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Activity {
    Key,
    Click,
}

/// Whether Deskmate can notice typing at all.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Status {
    Starting,
    Listening,
    /// The system hasn't given permission yet; the settings window explains how.
    NeedsPermission,
}

static SENDER: OnceLock<Sender<Activity>> = OnceLock::new();
static STATUS: Mutex<Status> = Mutex::new(Status::Starting);
static APP: OnceLock<AppHandle> = OnceLock::new();

/// Called from inside a system hook, so it only hands the activity on and returns at once.
fn report(activity: Activity) {
    if let Some(sender) = SENDER.get() {
        let _ = sender.send(activity);
    }
}

fn set_status(status: Status) {
    let mut current = STATUS.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if *current == status {
        return;
    }
    *current = status;
    if let Some(app) = APP.get() {
        let _ = app.emit("input-status", status);
    }
}

/// Starts listening on its own thread, and passes each activity on to the windows.
pub fn start(app: AppHandle) {
    let (sender, receiver) = channel();
    if SENDER.set(sender).is_err() {
        return;
    }
    let _ = APP.set(app.clone());
    std::thread::Builder::new()
        .name("activity".into())
        .spawn(move || {
            for activity in receiver {
                let _ = app.emit("activity", activity);
            }
        })
        .expect("couldn't start the activity thread");
    std::thread::Builder::new()
        .name("input listener".into())
        .spawn(system::listen)
        .expect("couldn't start the input listener");
}

#[tauri::command]
pub fn input_status() -> Status {
    *STATUS.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Asks the system for permission, where it has a way to ask.
#[tauri::command]
pub fn request_input_access() {
    #[cfg(target_os = "macos")]
    macos::request_access();
}
