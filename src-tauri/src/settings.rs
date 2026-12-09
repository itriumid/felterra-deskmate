//! Settings, kept in one small file in the app's configuration folder and nowhere else.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};

pub const SCALES: std::ops::RangeInclusive<u32> = 1..=5;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// How many screen pixels each of Tompel's pixels takes, from 1 to 5.
    pub scale: u32,
    /// Whether he's drawn small instead, to sit inside the taskbar; `scale` is kept for when
    /// he's back to a size of his own.
    pub taskbar_size: bool,
    pub react_to_typing: bool,
    pub react_to_clicks: bool,
    pub follow_cursor: bool,
    /// Minutes of steady work before Tompel suggests a break; 0 means never.
    pub break_reminder_minutes: u32,
    /// Whether the app starts when the user signs in. Off until it's switched on.
    pub start_with_computer: bool,
    /// Whether the app asks GitHub, once a launch, if there's a newer version. Off until it's
    /// switched on: it's the only thing the app sends anywhere.
    pub check_for_updates: bool,
    /// Where his window was last left, in physical pixels.
    pub position: Option<(i32, i32)>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            scale: 3,
            taskbar_size: false,
            react_to_typing: true,
            react_to_clicks: true,
            follow_cursor: true,
            break_reminder_minutes: 50,
            start_with_computer: false,
            check_for_updates: false,
            position: None,
        }
    }
}

impl Settings {
    /// Brings values from an edited or older file back into range.
    pub fn sanitized(mut self) -> Self {
        self.scale = self.scale.clamp(*SCALES.start(), *SCALES.end());
        self.break_reminder_minutes = self.break_reminder_minutes.min(240);
        self
    }
}

#[derive(Default)]
pub struct Store(pub Mutex<Settings>);

fn path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|folder| folder.join("settings.json"))
}

pub fn load(app: &AppHandle) -> Settings {
    path(app)
        .and_then(|file| std::fs::read_to_string(file).ok())
        .and_then(|text| serde_json::from_str::<Settings>(&text).ok())
        .unwrap_or_default()
        .sanitized()
}

pub fn save(app: &AppHandle) {
    let Some(file) = path(app) else { return };
    let settings = current(app);
    if let Some(folder) = file.parent() {
        let _ = std::fs::create_dir_all(folder);
    }
    if let Ok(text) = serde_json::to_string_pretty(&settings) {
        let _ = write_whole(&file, &text);
    }
}

/// Writes the file whole or not at all: into another file beside it, then put in its place in one
/// step. A crash or a power cut partway leaves the old settings, never half of the new ones, which
/// the app would throw away whole, and the installer might misread (`windows/hooks.nsh`).
fn write_whole(file: &std::path::Path, text: &str) -> std::io::Result<()> {
    use std::io::Write;
    let next = file.with_extension("json.next");
    let mut writing = std::fs::File::create(&next)?;
    writing.write_all(text.as_bytes())?;
    writing.sync_all()?;
    drop(writing);
    std::fs::rename(&next, file)
}

pub fn current(app: &AppHandle) -> Settings {
    app.state::<Store>().0.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).clone()
}

pub fn remember_position(app: &AppHandle, x: i32, y: i32) {
    app.state::<Store>().0.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).position = Some((x, y));
}

#[tauri::command]
pub fn get_settings(app: AppHandle) -> Settings {
    current(&app)
}

#[tauri::command]
pub fn set_settings(app: AppHandle, settings: Settings) -> Settings {
    let store = app.state::<Store>();
    let settings = {
        let mut stored = store.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        // The position belongs to the window, not to the settings window's copy.
        let mut settings = Settings { position: stored.position, ..settings }.sanitized();
        // Only what the system took: if it said no, the switch goes back.
        if settings.start_with_computer != stored.start_with_computer
            && crate::startup::set(&app, settings.start_with_computer).is_err()
        {
            settings.start_with_computer = stored.start_with_computer;
        }
        *stored = settings.clone();
        settings
    };
    save(&app);
    crate::desk::fit_pet(&app, &settings);
    let _ = app.emit("settings-changed", &settings);
    settings
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_missing_field_takes_its_default() {
        let settings: Settings = serde_json::from_str(r#"{"scale": 4}"#).unwrap();
        assert_eq!(settings, Settings { scale: 4, ..Settings::default() });
    }

    #[test]
    fn the_installer_can_read_start_with_computer() {
        // windows/hooks.nsh looks for this line, as written, to put the startup entry back after
        // an upgrade.
        let text = serde_json::to_string_pretty(&Settings { start_with_computer: true, ..Settings::default() }).unwrap();
        assert!(text.lines().any(|line| line.starts_with(r#"  "startWithComputer": true"#)), "{text}");
    }

    #[test]
    fn settings_are_written_whole_in_place_of_the_old() {
        let folder = std::env::temp_dir().join(format!("deskmate-settings-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let file = folder.join("settings.json");
        std::fs::write(&file, "old").unwrap();
        write_whole(&file, "new").unwrap();
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "new");
        assert!(!file.with_extension("json.next").exists());
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn values_are_brought_into_range() {
        let settings = Settings { scale: 40, break_reminder_minutes: 10_000, ..Settings::default() }.sanitized();
        assert_eq!((settings.scale, settings.break_reminder_minutes), (5, 240));
        assert_eq!(Settings { scale: 0, ..Settings::default() }.sanitized().scale, 1);
    }
}
