mod desk;
mod input;
mod links;
mod settings;
mod single_instance;
mod startup;

use tauri::{Manager, RunEvent, WindowEvent};

pub fn run() {
    tauri::Builder::default()
        .manage(settings::Store::default())
        .setup(|app| {
            let handle = app.handle().clone();
            let summoned = handle.clone();
            if !single_instance::claim(&handle, move || crate::desk::summon(&summoned)) {
                // Already running, and now showing him. Leave before saving anything over its
                // settings: `exit` here skips the app's own way out, which would.
                std::process::exit(0);
            }
            *app.state::<settings::Store>().0.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) =
                settings::load(&handle);
            startup::refresh(&handle, settings::current(&handle).start_with_computer);
            desk::create_tray(app)?;
            desk::place_pet(&handle);
            if let Some(pet) = app.get_webview_window("pet") {
                let moved = handle.clone();
                pet.on_window_event(move |event| match event {
                    WindowEvent::Moved(position) => settings::remember_position(&moved, position.x, position.y),
                    // Alt+F4 and the like would close his window for good while the app ran on;
                    // he's put away from the tray instead, and the app ends with Quit.
                    WindowEvent::CloseRequested { api, .. } => api.prevent_close(),
                    _ => {}
                });
            }
            input::start(handle);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            settings::get_settings,
            settings::set_settings,
            input::input_status,
            input::request_input_access,
            links::open_link,
            desk::open_settings,
            desk::show_pet_menu,
            desk::quit,
        ])
        .build(tauri::generate_context!())
        .expect("couldn't start Deskmate")
        .run(|app, event| match event {
            // Closing the settings window leaves Tompel at his desk; only Quit ends the app.
            RunEvent::ExitRequested { code: None, api, .. } => api.prevent_exit(),
            RunEvent::Exit => {
                settings::save(app);
                single_instance::release(app);
            }
            // On macOS, opening the app while it runs doesn't start a second copy: the running
            // one is told instead. Off the event loop, which is running this; see `open_settings`.
            #[cfg(target_os = "macos")]
            RunEvent::Reopen { .. } => {
                let app = app.clone();
                std::thread::spawn(move || desk::summon(&app));
            }
            _ => {}
        });
}
