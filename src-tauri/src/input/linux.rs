//! Linux: the kernel's input devices, `/dev/input/event*`. They can be read only by the `input`
//! group, so this needs you to join it; until then the settings window explains how. Reading them
//! works the same under X11 and Wayland.
//!
//! An event says its kind, a code and a value. Only presses are counted (value 1: not releases,
//! and not a held key repeating), and the code is used only to tell a mouse button from a key.

use super::{report, set_status, Activity, Status};
use std::collections::HashSet;
use std::fs::File;
use std::io::Read;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

/// `struct input_event`: a time (two longs), then a 16-bit kind, a 16-bit code and a 32-bit value.
const EVENT_SIZE: usize = if cfg!(target_pointer_width = "64") { 24 } else { 16 };
const KEY_OR_BUTTON: u16 = 1;
const PRESSED: i32 = 1;
/// Mouse buttons: `BTN_LEFT` up to `BTN_TASK`. Keyboard keys are below `0x100`.
const MOUSE_BUTTONS: std::ops::Range<u16> = 0x110..0x118;
const KEYBOARD_KEYS: std::ops::Range<u16> = 1..0x100;

/// What a block of events read from a device amounts to.
pub(crate) fn activities(events: &[u8]) -> Vec<Activity> {
    events
        .chunks_exact(EVENT_SIZE)
        .filter_map(|event| {
            let at = EVENT_SIZE - 8;
            let kind = u16::from_ne_bytes([event[at], event[at + 1]]);
            let code = u16::from_ne_bytes([event[at + 2], event[at + 3]]);
            let value = i32::from_ne_bytes([event[at + 4], event[at + 5], event[at + 6], event[at + 7]]);
            if kind != KEY_OR_BUTTON || value != PRESSED {
                None
            } else if MOUSE_BUTTONS.contains(&code) {
                Some(Activity::Click)
            } else if KEYBOARD_KEYS.contains(&code) {
                Some(Activity::Key)
            } else {
                None
            }
        })
        .collect()
}

/// Reads every device it can open, and looks for new ones (a keyboard plugged in) every few
/// seconds.
pub fn listen() {
    let open: Arc<Mutex<HashSet<PathBuf>>> = Arc::default();
    loop {
        let mut readable = 0;
        if let Ok(entries) = std::fs::read_dir("/dev/input") {
            for entry in entries.flatten() {
                let path = entry.path();
                let is_device = path.file_name().and_then(|name| name.to_str()).is_some_and(|name| name.starts_with("event"));
                if !is_device {
                    continue;
                }
                if open.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).contains(&path) {
                    readable += 1;
                    continue;
                }
                let Ok(file) = File::open(&path) else { continue };
                readable += 1;
                open.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).insert(path.clone());
                let open = Arc::clone(&open);
                let _ = std::thread::Builder::new().name("input device".into()).spawn(move || {
                    read_device(file);
                    // Unplugged, or gone: forget it so it can be found again.
                    open.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).remove(&path);
                });
            }
        }
        set_status(if readable > 0 { Status::Listening } else { Status::NeedsPermission });
        std::thread::sleep(Duration::from_secs(5));
    }
}

fn read_device(mut file: File) {
    let mut buffer = [0u8; EVENT_SIZE * 64];
    while let Ok(read) = file.read(&mut buffer) {
        if read == 0 {
            return;
        }
        for activity in activities(&buffer[..read]) {
            report(activity);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn event(kind: u16, code: u16, value: i32) -> Vec<u8> {
        let mut bytes = vec![0u8; EVENT_SIZE - 8];
        bytes.extend(kind.to_ne_bytes());
        bytes.extend(code.to_ne_bytes());
        bytes.extend(value.to_ne_bytes());
        bytes
    }

    #[test]
    fn counts_presses_only() {
        let events = [
            event(KEY_OR_BUTTON, 30, 1),     // a key pressed
            event(KEY_OR_BUTTON, 30, 2),     // held, repeating
            event(KEY_OR_BUTTON, 30, 0),     // released
            event(KEY_OR_BUTTON, 0x110, 1),  // the left mouse button
            event(KEY_OR_BUTTON, 0x14a, 1),  // a touch on a touchpad: neither
            event(2, 0, 5),                  // the mouse moving
        ]
        .concat();
        assert_eq!(activities(&events), vec![Activity::Key, Activity::Click]);
    }
}
