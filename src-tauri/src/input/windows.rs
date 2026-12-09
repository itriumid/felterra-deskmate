//! Windows: low-level keyboard and mouse hooks. Each hook looks only at the message's kind, a
//! key or a button going down or a key coming up, and passes every event on untouched. The
//! structure describing the key or the pointer is never read.
//!
//! Unlike macOS and Linux, Windows doesn't mark a held key's repeats, and telling them apart by
//! the key would mean reading which key it is. So they're told apart by what comes between: a
//! held key goes down again and again with nothing let go. Two keys down with nothing let go
//! between are typing, as with Shift and a letter; from the third on, they're taken as repeats.
//! A held key counts twice, then, and a chord of three or more keys counts as two.

use super::{report, set_status, Activity, Status};
use std::ffi::c_void;
use std::ptr::{null, null_mut};
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};

type HookProcedure = unsafe extern "system" fn(i32, usize, isize) -> isize;

#[repr(C)]
struct Message {
    window: *mut c_void,
    message: u32,
    w_parameter: usize,
    l_parameter: isize,
    time: u32,
    point_x: i32,
    point_y: i32,
    private: u32,
}

#[link(name = "user32")]
extern "system" {
    fn SetWindowsHookExW(hook: i32, procedure: HookProcedure, module: *mut c_void, thread: u32) -> *mut c_void;
    fn CallNextHookEx(hook: *mut c_void, code: i32, w_parameter: usize, l_parameter: isize) -> isize;
    fn GetMessageW(message: *mut Message, window: *mut c_void, first: u32, last: u32) -> i32;
}

#[link(name = "kernel32")]
extern "system" {
    fn GetModuleHandleW(name: *const u16) -> *mut c_void;
}

const KEYBOARD_LOW_LEVEL: i32 = 13;
const MOUSE_LOW_LEVEL: i32 = 14;
const KEY_DOWN: usize = 0x0100;
const KEY_UP: usize = 0x0101;
const SYSTEM_KEY_DOWN: usize = 0x0104;
const SYSTEM_KEY_UP: usize = 0x0105;
const LEFT_BUTTON_DOWN: usize = 0x0201;
const RIGHT_BUTTON_DOWN: usize = 0x0204;
const MIDDLE_BUTTON_DOWN: usize = 0x0207;
const EXTRA_BUTTON_DOWN: usize = 0x020B;

static RELEASED: AtomicBool = AtomicBool::new(true);
/// How many keys have gone down in a row with nothing let go between, past the first.
static HELD_RUN: AtomicU8 = AtomicU8::new(0);

/// How many keys have now gone down in a row with nothing let go between, past the first.
fn held_run(released: bool, run: u8) -> u8 {
    if released { 0 } else { run.saturating_add(1) }
}

/// Whether a key going down, that far into a run, is a held key repeating.
fn is_repeat(run: u8) -> bool {
    run >= 2
}

unsafe extern "system" fn on_keyboard(code: i32, kind: usize, details: isize) -> isize {
    if code >= 0 {
        match kind {
            KEY_DOWN | SYSTEM_KEY_DOWN => {
                let run = held_run(RELEASED.swap(false, Ordering::Relaxed), HELD_RUN.load(Ordering::Relaxed));
                HELD_RUN.store(run, Ordering::Relaxed);
                if !is_repeat(run) {
                    report(Activity::Key);
                }
            }
            KEY_UP | SYSTEM_KEY_UP => RELEASED.store(true, Ordering::Relaxed),
            _ => {}
        }
    }
    CallNextHookEx(null_mut(), code, kind, details)
}

unsafe extern "system" fn on_mouse(code: i32, kind: usize, details: isize) -> isize {
    if code >= 0 && matches!(kind, LEFT_BUTTON_DOWN | RIGHT_BUTTON_DOWN | MIDDLE_BUTTON_DOWN | EXTRA_BUTTON_DOWN) {
        report(Activity::Click);
    }
    CallNextHookEx(null_mut(), code, kind, details)
}

/// Installs both hooks on this thread and pumps its messages, which is what calls them.
pub fn listen() {
    // SAFETY: plain system calls; the procedures live for the whole program, and the message
    // structure is ours.
    unsafe {
        let module = GetModuleHandleW(null());
        let keyboard = SetWindowsHookExW(KEYBOARD_LOW_LEVEL, on_keyboard, module, 0);
        let mouse = SetWindowsHookExW(MOUSE_LOW_LEVEL, on_mouse, module, 0);
        if keyboard.is_null() && mouse.is_null() {
            set_status(Status::NeedsPermission);
            return;
        }
        set_status(Status::Listening);
        let mut message: Message = std::mem::zeroed();
        while GetMessageW(&mut message, null_mut(), 0, 0) > 0 {}
    }
}

#[cfg(test)]
mod tests {
    use super::{held_run, is_repeat};

    /// Plays keys going down (`true`) or coming up (`false`), and says which downs were reported.
    fn reported(events: &[bool]) -> Vec<bool> {
        let (mut released, mut run, mut out) = (true, 0, Vec::new());
        for &down in events {
            if down {
                run = held_run(released, run);
                released = false;
                out.push(!is_repeat(run));
            } else {
                released = true;
            }
        }
        out
    }

    #[test]
    fn typing_counts_every_key() {
        assert_eq!(reported(&[true, false, true, false, true, false]), [true, true, true]);
    }

    #[test]
    fn a_letter_after_holding_shift_counts() {
        // Shift down, a long wait, then A down with Shift still held.
        assert_eq!(reported(&[true, true, false, false]), [true, true]);
    }

    #[test]
    fn keys_overlapping_while_typing_fast_count() {
        // A down, B down, A up, C down, B up, C up.
        assert_eq!(reported(&[true, true, false, true, false, false]), [true, true, true]);
    }

    #[test]
    fn a_held_key_counts_twice_then_stops() {
        assert_eq!(reported(&[true, true, true, true, true, false]), [true, true, false, false, false]);
    }
}
