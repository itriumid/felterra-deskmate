//! Windows: low-level keyboard and mouse hooks. Each hook looks only at the message's kind, a
//! key or a button going down, and passes every event on untouched. The structure describing the
//! key or the pointer is never read.

use super::{report, set_status, Activity, Status};
use std::ffi::c_void;
use std::ptr::{null, null_mut};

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
const SYSTEM_KEY_DOWN: usize = 0x0104;
const LEFT_BUTTON_DOWN: usize = 0x0201;
const RIGHT_BUTTON_DOWN: usize = 0x0204;
const MIDDLE_BUTTON_DOWN: usize = 0x0207;
const EXTRA_BUTTON_DOWN: usize = 0x020B;

unsafe extern "system" fn on_keyboard(code: i32, kind: usize, details: isize) -> isize {
    if code >= 0 && (kind == KEY_DOWN || kind == SYSTEM_KEY_DOWN) {
        report(Activity::Key);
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
