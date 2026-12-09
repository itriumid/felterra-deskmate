# Felterra: Deskmate

![Tompel at his desk, in his poses: typing, looking about, washing, yawning, asleep](art/poses.png)

Tompel, from [Felterra: Tall Order](https://itrium.itch.io/felterra-tall-order), keeps you
company at your desk. He sits on top of your other windows, and when you type, he stomps along:
he kneads when you type slowly, stomps at an ordinary pace, and goes into a frenzy when you're
flying. When you click, his ears twitch. When you stop, he finds things to
do: he looks about, washes his face, yawns, and after a few quiet minutes he dozes off until you
come back. Pet him by clicking him, and drag him anywhere. At the Taskbar size he's drawn
small enough to sit inside the taskbar, and Sit on the taskbar in his menu puts him there. Right-click him for his menu, which is also where he's put away or quit. Clicks
anywhere he hasn't drawn go through to whatever's behind him.

He also keeps time for you:

- **A timer**, from the tray menu or the settings: he counts down above his head and calls you
  when it's up.
- **Break reminders**: after a stretch of steady work (50 minutes, unless you change it), he
  suggests getting up. Five minutes away from the keyboard counts as a break.

Free, open source, and private by design: **Deskmate knows *that* you type, never *what***, and it
sends nothing anywhere unless you switch on its update check, which only asks GitHub for the
latest version. [`PRIVACY.md`](PRIVACY.md) says exactly what it sees and where to check.

## Download

On [itch.io](https://itrium.itch.io/felterra-deskmate), or from this repository's
[releases](https://github.com/itriumid/felterra-deskmate/releases), for macOS, Windows and Linux.

Releases after 0.1.0 name their files without the version, so these links always get the newest:

| System | Link |
| --- | --- |
| macOS | [FelterraDeskmate_macos_universal.dmg](https://github.com/itriumid/felterra-deskmate/releases/latest/download/FelterraDeskmate_macos_universal.dmg) |
| Windows | [FelterraDeskmate_windows_x64-setup.exe](https://github.com/itriumid/felterra-deskmate/releases/latest/download/FelterraDeskmate_windows_x64-setup.exe), or [ARM](https://github.com/itriumid/felterra-deskmate/releases/latest/download/FelterraDeskmate_windows_arm64-setup.exe) |
| Windows, without installing | [FelterraDeskmate_windows_x64-portable.exe](https://github.com/itriumid/felterra-deskmate/releases/latest/download/FelterraDeskmate_windows_x64-portable.exe), or [ARM](https://github.com/itriumid/felterra-deskmate/releases/latest/download/FelterraDeskmate_windows_arm64-portable.exe) |
| Linux | [FelterraDeskmate_linux_amd64.AppImage](https://github.com/itriumid/felterra-deskmate/releases/latest/download/FelterraDeskmate_linux_amd64.AppImage), [.deb](https://github.com/itriumid/felterra-deskmate/releases/latest/download/FelterraDeskmate_linux_amd64.deb), [.rpm](https://github.com/itriumid/felterra-deskmate/releases/latest/download/FelterraDeskmate_linux_x86_64.rpm) |
| Linux, ARM | [FelterraDeskmate_linux_aarch64.AppImage](https://github.com/itriumid/felterra-deskmate/releases/latest/download/FelterraDeskmate_linux_aarch64.AppImage), [.deb](https://github.com/itriumid/felterra-deskmate/releases/latest/download/FelterraDeskmate_linux_arm64.deb), [.rpm](https://github.com/itriumid/felterra-deskmate/releases/latest/download/FelterraDeskmate_linux_aarch64.rpm) |

Deskmate isn't signed by Apple or Microsoft, so both warn you the first time:

- **macOS** says it can't check Felterra Deskmate for malware. Press Done, then open System
  Settings, go to Privacy & Security, and press Open Anyway next to Felterra Deskmate.
- **Windows** SmartScreen says it protected your PC. Press More info, then Run anyway.

The code is all [here](https://github.com/itriumid/felterra-deskmate), and every release is built
from it by GitHub Actions, in the open.

### Letting him see you type

- **macOS** asks for Input Monitoring the first time. Switch on Felterra Deskmate there, and he
  notices the next key you press.
- **Windows** needs nothing.
- **Linux** needs you in the `input` group, then a fresh login:
  `sudo usermod -aG input $USER`. That works the same under X11 and Wayland.

Without it he does everything else: looks about, naps, keeps your timers.

### Starting with your computer

Off unless you switch it on in the settings. It makes one entry, with each system's own means: a
`Run` value named Felterra Deskmate on Windows, the app's login item on macOS, and an autostart
file on Linux. Opening Deskmate again while it runs brings Tompel back instead of starting a
second one. Updating or reinstalling keeps the one entry pointing at the app that's there; the
Windows `.exe` and `.msi` uninstallers remove it, and so does switching the setting off.
Installed twice, say once from each installer, there's still one entry and one Tompel. The entry
is for whichever copy last started while no other was running. To keep only one of them, quit
Deskmate, uninstall the other, and then open the one you kept: the `.msi` uninstaller removes the
entry whichever copy it's for, and opening the copy you kept puts it back.

### Under Wayland

Wayland doesn't let an application keep itself above other windows or say where the cursor is,
so on GNOME he can end up behind your windows and looks straight ahead. KDE Plasma, Sway and
Hyprland keep him on top. Under X11 everything works.

## Building it

Tauri 2, with a SvelteKit frontend and a Rust backend. You need [Node.js](https://nodejs.org)
24, [pnpm](https://pnpm.io), [Rust](https://rustup.rs), and Tauri's
[system dependencies](https://v2.tauri.app/start/prerequisites/).

| What | Command |
| --- | --- |
| Install | `pnpm install` |
| Run it | `pnpm tauri dev` |
| Type-check the frontend | `pnpm check` |
| Test the art, his behavior and the colors | `pnpm test` |
| Build the frontend | `pnpm build` |
| Test the Rust side | `cargo test` (from `src-tauri/`) |
| Draw his poses and the icon to `art/` | `pnpm art` |

### How it's put together

- **`src-tauri/src/input/`** notices typing and clicking, one file per system, with no
  dependencies. See [`PRIVACY.md`](PRIVACY.md).
- **`src/lib/art/tompel.ts`** draws Tompel in code: shapes for his body, light from the top left,
  an outline where parts meet, and his face stamped on. Every pose is drawn when it's first
  needed and kept. `pnpm art` draws them out to look over; after changing him, run
  `pnpm art && pnpm tauri icon art/icon.png` so the icon keeps up.
- **`src/lib/behavior.ts`** decides what he's doing at any moment. It knows only the time and what
  it's told, so the tests can run a whole afternoon of it in a moment.
- **`src/routes/+page.svelte`** is his window: see-through, on top, drawing a new frame only when
  something changes (about ten a second while he's awake, four while he sleeps).
- **`src/routes/settings/`** is the settings window, made when it's opened and gone when it's
  closed. Its colors come from [`@itrium/palettes`](https://github.com/itriumid/palettes).

## License

The code is free software under the [GNU General Public License, version 3](LICENSE). The name
Felterra and the logo aren't covered by that license: forks are welcome, under another name.

Made by [Itrium](https://itrium.id).
