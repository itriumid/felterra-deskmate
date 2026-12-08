//! macOS: a listen-only event tap. It can watch events go by but can't change or hold them back,
//! and the only thing read from a key event is whether it's the key repeating, so holding a key
//! down doesn't count as typing.

use super::{report, set_status, Activity, Status};
use std::ffi::c_void;
use std::ptr::null_mut;
use std::sync::atomic::{AtomicPtr, Ordering};
use std::time::Duration;

type EventRef = *mut c_void;
type TapCallback = extern "C" fn(*mut c_void, u32, EventRef, *mut c_void) -> EventRef;

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGEventTapCreate(
        tap: u32,
        place: u32,
        options: u32,
        events_of_interest: u64,
        callback: TapCallback,
        user_info: *mut c_void,
    ) -> *mut c_void;
    fn CGEventTapEnable(tap: *mut c_void, enable: bool);
    fn CGEventGetIntegerValueField(event: EventRef, field: u32) -> i64;
    fn CGPreflightListenEventAccess() -> bool;
    fn CGRequestListenEventAccess() -> bool;
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    static kCFRunLoopCommonModes: *const c_void;
    fn CFMachPortCreateRunLoopSource(allocator: *const c_void, port: *mut c_void, order: isize) -> *mut c_void;
    fn CFRunLoopGetCurrent() -> *mut c_void;
    fn CFRunLoopAddSource(run_loop: *mut c_void, source: *mut c_void, mode: *const c_void);
    fn CFRunLoopRun();
}

const SESSION_EVENT_TAP: u32 = 1;
const HEAD_INSERT_EVENT_TAP: u32 = 0;
const LISTEN_ONLY: u32 = 1;

const LEFT_MOUSE_DOWN: u32 = 1;
const RIGHT_MOUSE_DOWN: u32 = 3;
const KEY_DOWN: u32 = 10;
const OTHER_MOUSE_DOWN: u32 = 25;
/// The system switches a tap off if it's ever slow; it's switched straight back on.
const TAP_DISABLED_BY_TIMEOUT: u32 = 0xFFFF_FFFE;
const TAP_DISABLED_BY_USER_INPUT: u32 = 0xFFFF_FFFF;
/// `kCGKeyboardEventAutorepeat`: 1 when the event is a held key repeating.
const KEYBOARD_EVENT_AUTOREPEAT: u32 = 8;

static TAP: AtomicPtr<c_void> = AtomicPtr::new(null_mut());

extern "C" fn on_event(_proxy: *mut c_void, kind: u32, event: EventRef, _user_info: *mut c_void) -> EventRef {
    match kind {
        KEY_DOWN => {
            // SAFETY: the system hands the tap a valid event for the duration of this call.
            if unsafe { CGEventGetIntegerValueField(event, KEYBOARD_EVENT_AUTOREPEAT) } == 0 {
                report(Activity::Key);
            }
        }
        LEFT_MOUSE_DOWN | RIGHT_MOUSE_DOWN | OTHER_MOUSE_DOWN => report(Activity::Click),
        TAP_DISABLED_BY_TIMEOUT | TAP_DISABLED_BY_USER_INPUT => {
            let tap = TAP.load(Ordering::Acquire);
            if !tap.is_null() {
                // SAFETY: the tap was created below and is never released.
                unsafe { CGEventTapEnable(tap, true) };
            }
        }
        _ => {}
    }
    event
}

/// Waits for Input Monitoring permission, then listens until the app quits.
pub fn listen() {
    let mask = (1u64 << KEY_DOWN) | (1 << LEFT_MOUSE_DOWN) | (1 << RIGHT_MOUSE_DOWN) | (1 << OTHER_MOUSE_DOWN);
    let tap = loop {
        // SAFETY: plain calls with no pointers but the callback, which lives for the program.
        if unsafe { CGPreflightListenEventAccess() } {
            let tap = unsafe {
                CGEventTapCreate(SESSION_EVENT_TAP, HEAD_INSERT_EVENT_TAP, LISTEN_ONLY, mask, on_event, null_mut())
            };
            if !tap.is_null() {
                break tap;
            }
        }
        set_status(Status::NeedsPermission);
        std::thread::sleep(Duration::from_secs(2));
    };
    TAP.store(tap, Ordering::Release);
    // SAFETY: the tap is valid; the source and run loop belong to this thread, which runs it
    // for the rest of the program.
    unsafe {
        let source = CFMachPortCreateRunLoopSource(std::ptr::null(), tap, 0);
        CFRunLoopAddSource(CFRunLoopGetCurrent(), source, kCFRunLoopCommonModes);
        CGEventTapEnable(tap, true);
    }
    set_status(Status::Listening);
    unsafe { CFRunLoopRun() };
}

/// Shows the system's permission prompt the first time; after that it only lists the app in
/// System Settings, which the settings window opens.
pub fn request_access() {
    // SAFETY: no arguments.
    unsafe { CGRequestListenEventAccess() };
}
