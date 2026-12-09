//! Tompel's window, the settings window, and his menus: the tray's, and the one he shows when
//! he's right-clicked.

use crate::settings;
use tauri::menu::{CheckMenuItem, IsMenuItem, Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::TrayIconBuilder;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{
    App, AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, Window, Wry,
};

/// Tompel's canvas, in his own pixels: room for him and his desk, and above him for a bubble.
pub const CANVAS: (u32, u32) = (96, 104);
/// His window at the taskbar size, in logical pixels: the small Tompel (48 by 40) at the bottom,
/// in the middle, and room above him for his bubble, which needs more than he does. What he
/// hasn't drawn lets clicks through, so the room costs nothing.
pub const TASKBAR_WINDOW: (u32, u32) = (168, 100);
const TIMERS: [u32; 5] = [5, 15, 25, 45, 60];
/// How long he waves goodbye: `WAVE_LENGTH` in behavior.ts, and a moment more to finish.
const WAVE: std::time::Duration = std::time::Duration::from_millis(1700);

/// His window's size for his settings, in logical pixels.
pub fn pet_size(settings: &settings::Settings) -> (u32, u32) {
    if settings.taskbar_size {
        TASKBAR_WINDOW
    } else {
        (CANVAS.0 * settings.scale, CANVAS.1 * settings.scale)
    }
}

/// Where a window of `old` size at `position` goes when it becomes `new` size, so that the middle
/// of its bottom edge stays put: he grows or shrinks where he sits, on the taskbar or anywhere.
fn anchored(position: (i32, i32), old: (u32, u32), new: (u32, u32)) -> (i32, i32) {
    (
        position.0 + (old.0 as i32 - new.0 as i32) / 2,
        position.1 + old.1 as i32 - new.1 as i32,
    )
}

/// Sizes his window for his settings, keeping his feet where they were, and keeps it on its
/// screen: near an edge it's moved back in, only as far as it has to be.
pub fn fit_pet(app: &AppHandle, settings: &settings::Settings) {
    let Some(window) = app.get_webview_window("pet") else { return };
    let (width, height) = pet_size(settings);
    let size = LogicalSize::new(width, height).to_physical::<i32>(window.scale_factor().unwrap_or(1.0));
    if let (Ok(position), Ok(old)) = (window.outer_position(), window.outer_size()) {
        let new = (size.width as u32, size.height as u32);
        if (old.width, old.height) != new {
            let (x, y) = anchored((position.x, position.y), (old.width, old.height), new);
            let _ = window.set_position(PhysicalPosition::new(x, y));
        }
    }
    let _ = window.set_size(size);
    keep_on_screen(&window, size);
}

/// Sits him at the bottom of his screen, his feet on its edge, on the taskbar if it's there.
pub fn sit_on_taskbar(app: &AppHandle) {
    let Some(window) = app.get_webview_window("pet") else { return };
    let (Ok(position), Ok(size), Ok(Some(monitor))) = (window.outer_position(), window.outer_size(), window.current_monitor())
    else {
        return;
    };
    let bottom = monitor.position().y + monitor.size().height as i32;
    let _ = window.set_position(PhysicalPosition::new(position.x, bottom - size.height as i32));
    set_on_desk(app, true);
}

/// Keeps him within the whole screen, not just the part windows are given: he may sit on the
/// taskbar or the Dock if he's put there.
fn keep_on_screen(window: &WebviewWindow, size: PhysicalSize<i32>) {
    let (Ok(position), Ok(Some(monitor))) = (window.outer_position(), window.current_monitor()) else { return };
    let (left, top) = (monitor.position().x, monitor.position().y);
    let (right, bottom) = (left + monitor.size().width as i32, top + monitor.size().height as i32);
    let x = position.x.min(right - size.width).max(left);
    let y = position.y.min(bottom - size.height).max(top);
    if (x, y) != (position.x, position.y) {
        let _ = window.set_position(PhysicalPosition::new(x, y));
    }
}

/// Puts him where he was left, if that's still on a screen; otherwise at the bottom right of
/// the main screen, sitting on whatever's at the bottom of it.
pub fn place_pet(app: &AppHandle) {
    let Some(window) = app.get_webview_window("pet") else { return };
    let settings = settings::current(app);
    fit_pet(app, &settings);
    let size = window.outer_size().unwrap_or_default();
    let on_a_screen = settings.position.is_some_and(|(x, y)| {
        window.available_monitors().unwrap_or_default().iter().any(|monitor| {
            let (at, extent) = (monitor.position(), monitor.size());
            let (center_x, center_y) = (x + size.width as i32 / 2, y + size.height as i32 / 2);
            center_x >= at.x && center_x < at.x + extent.width as i32 && center_y >= at.y && center_y < at.y + extent.height as i32
        })
    });
    let position = match settings.position {
        Some((x, y)) if on_a_screen => Some(PhysicalPosition::new(x, y)),
        _ => window.primary_monitor().ok().flatten().map(|monitor| {
            let area = monitor.work_area();
            let margin = (24.0 * monitor.scale_factor()) as i32;
            PhysicalPosition::new(
                area.position.x + area.size.width as i32 - size.width as i32 - margin,
                area.position.y + area.size.height as i32 - size.height as i32,
            )
        }),
    };
    if let Some(position) = position {
        let _ = window.set_position(position);
    }
    let _ = window.show();
}

/// Asynchronous, so it runs off the event loop: making a window from a synchronous command, or
/// from the event loop's own thread, can deadlock on Windows.
#[tauri::command]
pub async fn open_settings(app: AppHandle) {
    show_settings(&app);
}

fn show_settings(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("settings") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        return;
    }
    // Made when it's opened and closed for good when it's closed, so it costs nothing between.
    let _ = WebviewWindowBuilder::new(app, "settings", WebviewUrl::App("settings".into()))
        .title("Deskmate settings")
        .inner_size(440.0, 640.0)
        .min_inner_size(380.0, 420.0)
        .center()
        .build();
}

/// The tray menu's "Tompel on the desk", kept so it stays true however he's shown or put away.
struct OnDesk(CheckMenuItem<Wry>);

/// How many times he's been shown, so a goodbye still waving can tell he was brought back in the
/// meantime, and not put him away after all.
static SHOWN: AtomicU64 = AtomicU64::new(0);

/// Shows him, or puts him away until he's brought back from the tray or the app is opened again.
pub fn set_on_desk(app: &AppHandle, shown: bool) {
    if shown {
        SHOWN.fetch_add(1, Ordering::SeqCst);
    }
    if let Some(window) = app.get_webview_window("pet") {
        let _ = if shown { window.show() } else { window.hide() };
    }
    if let Some(on_desk) = app.try_state::<OnDesk>() {
        let _ = on_desk.0.set_checked(shown);
    }
}

/// Has him wave goodbye, if he's out to wave, and then does what was asked.
fn after_goodbye(app: &AppHandle, then: impl FnOnce(&AppHandle) + Send + 'static) {
    let shown = app.get_webview_window("pet").and_then(|window| window.is_visible().ok()).unwrap_or(false);
    if !shown || app.emit_to("pet", "goodbye", ()).is_err() {
        then(app);
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(WAVE);
        then(&app);
    });
}

/// Puts him away, once he's waved, unless he's been shown again while he waved.
fn put_away(app: &AppHandle) {
    let shown = SHOWN.load(Ordering::SeqCst);
    after_goodbye(app, move |app| {
        if SHOWN.load(Ordering::SeqCst) == shown {
            set_on_desk(app, false);
        }
    });
}

/// Quits, once he's waved.
fn quit_after_goodbye(app: &AppHandle) {
    after_goodbye(app, |app| app.exit(0));
}

/// Someone opened the app while it was already running: they want him, and somewhere to
/// change things or quit.
pub fn summon(app: &AppHandle) {
    set_on_desk(app, true);
    show_settings(app);
}

fn timer_menu(app: &AppHandle) -> tauri::Result<Submenu<Wry>> {
    let items = TIMERS
        .iter()
        .map(|minutes| MenuItem::with_id(app, format!("timer-{minutes}"), format!("{minutes} minutes"), true, None::<&str>))
        .collect::<tauri::Result<Vec<_>>>()?;
    let references: Vec<&dyn IsMenuItem<Wry>> = items.iter().map(|item| item as &dyn IsMenuItem<Wry>).collect();
    Submenu::with_id_and_items(app, "timers", "Start a timer", true, &references)
}

pub fn create_tray(app: &App) -> tauri::Result<()> {
    let handle = app.handle();
    let on_desk = CheckMenuItem::with_id(app, "on-desk", "Tompel on the desk", true, true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &on_desk,
            &PredefinedMenuItem::separator(app)?,
            &timer_menu(handle)?,
            &MenuItem::with_id(app, "timer-stop", "Stop the timer", true, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "settings", "Settings…", true, None::<&str>)?,
            &MenuItem::with_id(app, "quit", "Quit Deskmate", true, None::<&str>)?,
        ],
    )?;
    app.manage(OnDesk(on_desk));
    // One handler for every menu: the tray's, and his own when he's right-clicked.
    app.on_menu_event(on_menu);

    let mut tray = TrayIconBuilder::with_id("deskmate").tooltip("Felterra: Deskmate").menu(&menu).show_menu_on_left_click(true);
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

/// His own menu, where anyone who right-clicks him finds how to put him away or quit.
#[tauri::command]
pub async fn show_pet_menu(app: AppHandle, window: Window) -> Result<(), String> {
    let menu = (|| {
        Menu::with_items(
            &app,
            &[
                &timer_menu(&app)?,
                &MenuItem::with_id(&app, "timer-stop", "Stop the timer", true, None::<&str>)?,
                &PredefinedMenuItem::separator(&app)?,
                &MenuItem::with_id(&app, "sit-on-taskbar", "Sit on the taskbar", true, None::<&str>)?,
                &MenuItem::with_id(&app, "settings", "Settings…", true, None::<&str>)?,
                &MenuItem::with_id(&app, "put-away", "Put Tompel away", true, None::<&str>)?,
                &MenuItem::with_id(&app, "quit", "Quit Deskmate", true, None::<&str>)?,
            ],
        )
    })()
    .map_err(|error| error.to_string())?;
    window.popup_menu(&menu).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn quit(app: AppHandle) {
    quit_after_goodbye(&app);
}

fn on_menu(app: &AppHandle, event: MenuEvent) {
    let id = event.id().as_ref();
    match id {
        // The tray's check has already flipped by the time this runs.
        "on-desk" => {
            let shown = app.try_state::<OnDesk>().is_none_or(|on_desk| on_desk.0.is_checked().unwrap_or(true));
            if shown { set_on_desk(app, true) } else { put_away(app) }
        }
        "put-away" => put_away(app),
        "sit-on-taskbar" => sit_on_taskbar(app),
        "timer-stop" => {
            let _ = app.emit_to("pet", "timer", 0u32);
        }
        "settings" => {
            // Off the event loop, which is running this; see `open_settings`.
            let app = app.clone();
            std::thread::spawn(move || show_settings(&app));
        }
        "quit" => quit_after_goodbye(app),
        _ => {
            if let Some(minutes) = id.strip_prefix("timer-").and_then(|minutes| minutes.parse::<u32>().ok()) {
                let _ = app.emit_to("pet", "timer", minutes);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn his_window_fits_his_size() {
        let medium = settings::Settings { scale: 3, ..settings::Settings::default() };
        assert_eq!(pet_size(&medium), (288, 312));
        let taskbar = settings::Settings { taskbar_size: true, ..medium };
        assert_eq!(pet_size(&taskbar), TASKBAR_WINDOW);
    }

    #[test]
    fn resizing_keeps_his_feet_where_they_were() {
        // Medium down to the taskbar size and back: the bottom stays at 1212 and the middle at
        // 244 both ways.
        assert_eq!(anchored((100, 900), (288, 312), (168, 100)), (160, 1112));
        assert_eq!(anchored((160, 1112), (168, 100), (288, 312)), (100, 900));
    }
}
