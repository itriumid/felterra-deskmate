//! The few pages the app can open, in your browser. The windows ask for one by name; they can't
//! pass an address of their own.

use serde::Deserialize;
use std::process::Command;

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Link {
    Source,
    Privacy,
    TallOrder,
    /// Deskmate's own page, where every version is.
    Deskmate,
    /// macOS's Input Monitoring list, where the app is switched on.
    InputMonitoring,
}

impl Link {
    fn address(self) -> &'static str {
        match self {
            Link::Source => "https://github.com/itriumid/felterra-deskmate",
            Link::Privacy => "https://github.com/itriumid/felterra-deskmate/blob/main/PRIVACY.md",
            Link::TallOrder => "https://itrium.itch.io/felterra-tall-order",
            Link::Deskmate => "https://itrium.itch.io/felterra-deskmate",
            Link::InputMonitoring => "x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent",
        }
    }
}

#[tauri::command]
pub fn open_link(link: Link) -> Result<(), String> {
    let address = link.address();
    #[cfg(target_os = "macos")]
    let mut command = Command::new("open");
    #[cfg(target_os = "windows")]
    let mut command = Command::new("explorer");
    #[cfg(target_os = "linux")]
    let mut command = Command::new("xdg-open");
    let mut child = command.arg(address).spawn().map_err(|error| error.to_string())?;
    // Collected once it's handed the address over, so it doesn't linger.
    std::thread::spawn(move || child.wait());
    Ok(())
}
