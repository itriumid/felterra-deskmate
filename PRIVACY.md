# Privacy

Deskmate reacts to your typing, so it has to be told when you type. That's the same kind of
access a keylogger has, and you shouldn't have to take our word for what we do with it. So here
is exactly what happens, and where to check it.

## What Deskmate knows

**That a key went down, or a mouse button. Never which one.** The listener in
[`src-tauri/src/input/`](src-tauri/src/input/) turns every event into one of two words, `key`
or `click`, and that's all that leaves it. No key, no character, no text, no pointer position.
Nothing is written to disk or logged, and the only things kept in memory are times, never what
was pressed ([`behavior.ts`](src/lib/behavior.ts)):

- **When recent keys went down**, to set how fast Tompel stomps. Only the last second's count,
  but the list is trimmed when the next key goes down, so after you stop typing it still holds
  that last second's times until you type again. Clicks aren't in it.
- **When you last pressed a key or clicked**, and when your current stretch of work began, for
  the break reminder and to know when he can doze off. Each new key or click replaces the last.

All of it is gone when Deskmate quits.

How each system's listener gets there:

| System | How it listens | What it reads from an event |
| --- | --- | --- |
| macOS | A listen-only event tap ([`macos.rs`](src-tauri/src/input/macos.rs)): it can watch events go by, never change or block them | The event's kind (key down, button down), and whether a key is repeating because it's held |
| Windows | Low-level keyboard and mouse hooks ([`windows.rs`](src-tauri/src/input/windows.rs)) | The message's kind (key down, key up, button down), and whether a key came up between two going down, to tell a held key repeating from typing; the structure that names the key is never read |
| Linux | The kernel's input devices ([`linux.rs`](src-tauri/src/input/linux.rs)) | The event's kind and value (pressed, released, repeating), and its code only to tell a mouse button from a key |

The listener uses no library: each file calls its system's own interface directly, so all of the
code that sees your input is in those three files and [`mod.rs`](src-tauri/src/input/mod.rs).

**Where your cursor is, roughly, so Tompel can look at it.** Four times a second, while he's
awake and you haven't switched this off, the window asks where the cursor is and turns it into
left, right, up, down or ahead. The position itself goes nowhere.

**Whether your cursor is over him, so clicks beside him go through.** His window is a rectangle,
and he isn't, so it asks where the cursor is for as long as the app runs, whatever the setting
above: 25 times a second near his window, 5 times a second farther away. Each answer is checked
against his picture, to decide whether his window takes the next click, and then dropped. It's
never kept or sent.

## What Deskmate keeps

One file, `settings.json`, in the app's configuration folder: Tompel's size, what he reacts to,
your break reminder, whether it starts with your computer and checks for updates, and where you
left his window. And the settings window's light or dark theme and color palette, which it keeps
in its own local storage as `deskmate:theme` and `deskmate:palette`.

While it runs, it keeps one more thing so a second copy can tell it's running, and ask it to show
Tompel instead of starting another: a lock file, `running.lock`, and a socket file,
`running.sock`, in the app's data folder on macOS and Linux (the socket is removed when it
quits; the lock file is empty), or a named event, which isn't a file, on Windows. Only
"someone opened the app again" ever passes through it
([`single_instance.rs`](src-tauri/src/single_instance.rs)).

If you switch on starting with your computer, it makes one entry for that, and takes it away when
you switch it off ([`startup.rs`](src-tauri/src/startup.rs)): a `Run` value named Felterra
Deskmate under your user's registry key on Windows, the app's login item on macOS, and
`id.itrium.deskmate.desktop` in your autostart folder on Linux. Nothing else is written anywhere.

## What Deskmate sends

**Nothing, unless you switch on the update check. Then one question, once a launch.** Its
Content Security Policy in [`tauri.conf.json`](src-tauri/tauri.conf.json) allows exactly one
address outside the app, `https://api.github.com`, and that's only used by
[`updates.ts`](src/lib/updates.ts), which is off until you switch on "Tell me when there's a new
version" in the settings.

When it's on, each time Deskmate starts it asks GitHub for the latest release of Deskmate, with
no cookies and nothing about you or your computer in the question. GitHub sees your internet
address, as with any request, and the browser engine's usual headers. If the answer names a
newer version, Tompel says so; the only thing read from the answer is the version number, and
his link goes to Deskmate's page from the app's fixed list, not anywhere the answer says.
Nothing is downloaded or installed.

The links in the settings window and Tompel's menu open in your own browser, and they're a
fixed list in [`links.rs`](src-tauri/src/links.rs).

No account, no analytics, no crash reports. Updates come from wherever you installed it: itch.io,
GitHub or Homebrew.

## The permission prompts

- **macOS** asks for Input Monitoring, and its wording ("receive keystrokes from any application")
  is about what the permission allows, not what an app does with it. You can switch it off in
  System Settings → Privacy & Security → Input Monitoring at any time; Tompel then simply stops
  typing along.
- **Linux** has no prompt: reading input devices takes membership of the `input` group. That
  group can read every keystroke on the machine, for any program you run, so join it knowingly.
  Without it, Tompel still does everything except type along.
- **Windows** doesn't ask.

Questions, or something here that doesn't match the code: [open an issue](https://github.com/itriumid/felterra-deskmate/issues).
