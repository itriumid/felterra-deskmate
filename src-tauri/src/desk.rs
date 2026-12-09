//! Tompel's window, the settings window, and the tray menu.

use crate::settings;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::TrayIconBuilder;
use tauri::{
    App, AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

/// Tompel's canvas, in his own pixels: room for him and his desk, and above him for a bubble.
pub const CANVAS: (u32, u32) = (96, 104);
const TIMERS: [u32; 5] = [5, 15, 25, 45, 60];

/// Sizes his window for a scale, and keeps it on its screen: his window grows right and down
/// from where it is, so near an edge it's moved back in, only as far as it has to be.
pub fn fit_pet(app: &AppHandle, scale: u32) {
    let Some(window) = app.get_webview_window("pet") else { return };
    let size = LogicalSize::new(CANVAS.0 * scale, CANVAS.1 * scale);
    let _ = window.set_size(size);
    keep_on_screen(&window, size.to_physical(window.scale_factor().unwrap_or(1.0)));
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
    fit_pet(app, settings.scale);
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

pub fn create_tray(app: &App) -> tauri::Result<()> {
    let on_desk = CheckMenuItem::with_id(app, "on-desk", "Tompel on the desk", true, true, None::<&str>)?;
    let timer_items = TIMERS
        .iter()
        .map(|minutes| MenuItem::with_id(app, format!("timer-{minutes}"), format!("{minutes} minutes"), true, None::<&str>))
        .collect::<tauri::Result<Vec<_>>>()?;
    let timer_references: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> =
        timer_items.iter().map(|item| item as &dyn tauri::menu::IsMenuItem<tauri::Wry>).collect();
    let timers = Submenu::with_id_and_items(app, "timers", "Start a timer", true, &timer_references)?;
    let stop_timer = MenuItem::with_id(app, "timer-stop", "Stop the timer", true, None::<&str>)?;
    let open = MenuItem::with_id(app, "settings", "Settings…", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Deskmate", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &on_desk,
            &PredefinedMenuItem::separator(app)?,
            &timers,
            &stop_timer,
            &PredefinedMenuItem::separator(app)?,
            &open,
            &quit,
        ],
    )?;

    let mut tray = TrayIconBuilder::with_id("deskmate")
        .tooltip("Felterra: Deskmate")
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(move |app, event| {
            let id = event.id().as_ref();
            match id {
                "on-desk" => {
                    if let Some(window) = app.get_webview_window("pet") {
                        let _ = if on_desk.is_checked().unwrap_or(true) { window.show() } else { window.hide() };
                    }
                }
                "timer-stop" => {
                    let _ = app.emit_to("pet", "timer", 0u32);
                }
                "settings" => {
                    // Off the event loop, which is running this; see `open_settings`.
                    let app = app.clone();
                    std::thread::spawn(move || show_settings(&app));
                }
                "quit" => app.exit(0),
                _ => {
                    if let Some(minutes) = id.strip_prefix("timer-").and_then(|minutes| minutes.parse::<u32>().ok()) {
                        let _ = app.emit_to("pet", "timer", minutes);
                    }
                }
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}
