//! Windows: low-level keyboard and mouse hooks. Each hook looks only at the message's kind, a
//! key or a button going down or a key coming up, and passes every event on untouched. The
//! structure describing the key or the pointer is never read.
//!
//! Unlike macOS and Linux, Windows doesn't mark a held key's repeats, and telling them apart by
//! the key would mean reading which key it is. So they're told apart by timing instead: a held
//! key repeats only after a pause with nothing let go, and then keeps on with nothing let go.

use super::{report, set_status, Activity, Status};
use std::ffi::c_void;
use std::ptr::{null, null_mut};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::OnceLock;
use std::time::Instant;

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

/// Windows waits at least a quarter of a second before a held key starts repeating; two keys
/// pressed together while typing come closer than this.
const REPEAT_DELAY_MILLISECONDS: u64 = 200;

static STARTED: OnceLock<Instant> = OnceLock::new();
static LAST_DOWN: AtomicU64 = AtomicU64::new(0);
static RELEASED: AtomicBool = AtomicBool::new(true);
static REPEATING: AtomicBool = AtomicBool::new(false);

/// Whether a key going down is a held key repeating: nothing has been let go since the last key
/// went down, and either that one was a repeat too or it went down long enough ago.
fn is_repeat(released: bool, was_repeating: bool, since_last: u64) -> bool {
    !released && (was_repeating || since_last >= REPEAT_DELAY_MILLISECONDS)
}

unsafe extern "system" fn on_keyboard(code: i32, kind: usize, details: isize) -> isize {
    if code >= 0 {
        match kind {
            KEY_DOWN | SYSTEM_KEY_DOWN => {
                let now = STARTED.get_or_init(Instant::now).elapsed().as_millis() as u64;
                let since_last = now.saturating_sub(LAST_DOWN.swap(now, Ordering::Relaxed));
                let released = RELEASED.swap(false, Ordering::Relaxed);
                let repeat = is_repeat(released, REPEATING.load(Ordering::Relaxed), since_last);
                REPEATING.store(repeat, Ordering::Relaxed);
                if !repeat {
                    report(Activity::Key);
                }
            }
            KEY_UP | SYSTEM_KEY_UP => RELEASED.store(true, Ordering::Relaxed),
            _ => {}
        }
    }
    CallNextHookEx(null_mut(), code, kind, details)
}

#[cfg(test)]
mod tests {
    use super::is_repeat;

    #[test]
    fn a_key_after_one_was_let_go_is_typing() {
        assert!(!is_repeat(true, false, 5));
        assert!(!is_repeat(true, true, 1000));
    }

    #[test]
    fn two_keys_pressed_together_are_typing() {
        assert!(!is_repeat(false, false, 60));
    }

    #[test]
    fn a_held_key_repeating_is_not() {
        assert!(is_repeat(false, false, 500));
        assert!(is_repeat(false, true, 33));
    }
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
