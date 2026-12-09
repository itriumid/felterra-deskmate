<script lang="ts">
  import { onMount } from "svelte";
  import { getVersion } from "@tauri-apps/api/app";
  import { invoke } from "@tauri-apps/api/core";
  import { emitTo } from "@tauri-apps/api/event";
  import { PalettePicker, ThemeSwitcher } from "@itrium/palettes";
  import { theme } from "#lib/theme.ts";
  import {
    getInputStatus,
    getSettings,
    onInputStatus,
    openLink,
    requestInputAccess,
    setSettings,
    type InputStatus,
    type Settings,
  } from "#lib/settings.ts";

  /** His sizes: drawn small for the taskbar, or his own picture with each pixel `scale` across. */
  const SIZES = [
    { scale: 0, label: "Taskbar" },
    { scale: 1, label: "Tiny" },
    { scale: 2, label: "Small" },
    { scale: 3, label: "Medium" },
    { scale: 4, label: "Large" },
    { scale: 5, label: "Huge" },
  ];
  const sizeOf = (settings: Settings) => (settings.taskbarSize ? 0 : settings.scale);
  const chooseSize = (scale: number) => change(scale === 0 ? { taskbarSize: true } : { taskbarSize: false, scale });
  const REMINDERS = [0, 25, 50, 90];
  const TIMERS = [5, 15, 25, 45, 60];

  let settings = $state<Settings | null>(null);
  let inputStatus = $state<InputStatus>("starting");
  let version = $state("");
  const system = navigator.userAgent.includes("Mac")
    ? "macos"
    : navigator.userAgent.includes("Windows")
      ? "windows"
      : "linux";

  // Saves go one at a time, each from the last one the app confirmed, so a change made while
  // another is saving can't put back what that one changed.
  let confirmed: Settings | null = null;
  let waiting: Partial<Settings> = {};
  let saving = Promise.resolve();
  function change(update: Partial<Settings>) {
    if (!settings) return;
    settings = { ...settings, ...update };
    waiting = { ...waiting, ...update };
    saving = saving.then(async () => {
      if (!confirmed || Object.keys(waiting).length === 0) return;
      const batch = waiting;
      waiting = {};
      try {
        confirmed = await setSettings({ ...confirmed, ...batch });
      } catch {
        // Not saved: the controls go back to what was.
      }
      settings = { ...confirmed, ...waiting };
    });
  }

  async function askForAccess() {
    await requestInputAccess();
    await openLink("input-monitoring");
  }

  onMount(() => {
    getSettings().then((loaded) => (settings = confirmed = loaded));
    getInputStatus().then((status) => (inputStatus = status));
    getVersion().then((mine) => (version = mine));
    const stop = onInputStatus((status) => (inputStatus = status));
    return () => stop.then((unlisten) => unlisten());
  });
</script>

<main>
  <header>
    <img src="/icon.png" alt="" width="48" height="48" />
    <div>
      <h1>Felterra: Deskmate</h1>
      <p class="muted">Tompel keeps you company. He stomps along when you type, and finds things to do when you don't.</p>
    </div>
  </header>

  <section aria-labelledby="access-heading" class="card" class:attention={inputStatus === "needs-permission"}>
    <h2 id="access-heading">Seeing you type</h2>
    {#if inputStatus === "listening"}
      <p>Tompel can see <em>that</em> you type and click. He never sees <em>what</em>: no key, no text, no position.</p>
    {:else if inputStatus === "needs-permission"}
      {#if system === "macos"}
        <p>
          macOS asks before any app watches the keyboard. Its prompt says the app can "receive keystrokes from
          any application". Deskmate only counts that a key went down, and the code that does it is short enough to read.
        </p>
        <p>Switch on Felterra Deskmate under Input Monitoring, and Tompel will notice the next key you press.</p>
        <button class="primary" onclick={askForAccess}>Open Input Monitoring</button>
        <p class="muted">
          Not in the list? Press + under the list, choose Felterra Deskmate from Applications, then quit Tompel
          from the tray and open him again.
        </p>
      {:else if system === "linux"}
        <p>
          Linux lets only the <code>input</code> group read the keyboard. Join it, then log out and back in:
        </p>
        <pre><code>sudo usermod -aG input $USER</code></pre>
        <p class="muted">
          That group can read every key, so it's worth knowing what you're agreeing to. Deskmate uses it only to
          count presses.
        </p>
      {:else}
        <p>Windows didn't let Deskmate listen for typing. Restarting it usually helps.</p>
      {/if}
    {:else}
      <p class="muted">Starting up…</p>
    {/if}
    <button class="link" onclick={() => openLink("privacy")}>How Deskmate handles your input</button>
  </section>

  {#if settings}
    <section aria-labelledby="size-heading">
      <h2 id="size-heading">Size</h2>
      <div class="segmented" role="radiogroup" aria-labelledby="size-heading">
        {#each SIZES as size (size.scale)}
          <label class:selected={sizeOf(settings) === size.scale}>
            <input
              type="radio"
              name="size"
              value={size.scale}
              checked={sizeOf(settings) === size.scale}
              onchange={() => chooseSize(size.scale)}
            />
            {size.label}
          </label>
        {/each}
      </div>
      <p class="muted">
        Taskbar draws him small enough to sit inside it. Right-click him and choose Sit on the taskbar to put him
        there.
      </p>
    </section>

    <section aria-labelledby="notice-heading">
      <h2 id="notice-heading">Tompel notices</h2>
      <label class="check">
        <input type="checkbox" checked={settings.reactToTyping} onchange={(event) => change({ reactToTyping: event.currentTarget.checked })} />
        When you type, and stomps along
      </label>
      <label class="check">
        <input type="checkbox" checked={settings.reactToClicks} onchange={(event) => change({ reactToClicks: event.currentTarget.checked })} />
        When you click
      </label>
      <label class="check">
        <input type="checkbox" checked={settings.followCursor} onchange={(event) => change({ followCursor: event.currentTarget.checked })} />
        Where your cursor is, and watches it
      </label>
    </section>

    <section aria-labelledby="breaks-heading">
      <h2 id="breaks-heading">Breaks</h2>
      <label class="field">
        Remind me to stretch after
        <select
          value={settings.breakReminderMinutes}
          onchange={(event) => change({ breakReminderMinutes: Number(event.currentTarget.value) })}
        >
          {#each REMINDERS as minutes (minutes)}
            <option value={minutes}>{minutes === 0 ? "Never" : `${minutes} minutes of work`}</option>
          {/each}
        </select>
      </label>
      {#if inputStatus === "listening"}
        <p class="muted">Five minutes away from the keyboard counts as a break, and starts the count again.</p>
      {:else}
        <p class="muted">
          Until Tompel can see you type, he can't tell work from a break, so he reminds you on the clock instead.
        </p>
      {/if}
    </section>

    <section aria-labelledby="timer-heading">
      <h2 id="timer-heading">Timer</h2>
      <p class="muted">Tompel counts down above his head and calls you when it's done. The tray menu has these too.</p>
      <div class="buttons">
        {#each TIMERS as minutes (minutes)}
          <button onclick={() => emitTo("pet", "timer", minutes)}>{minutes} min</button>
        {/each}
        <button onclick={() => emitTo("pet", "timer", 0)}>Stop</button>
      </div>
    </section>

    <section aria-labelledby="startup-heading">
      <h2 id="startup-heading">Starting and updates</h2>
      <label class="check">
        <input
          type="checkbox"
          checked={settings.startWithComputer}
          onchange={(event) => change({ startWithComputer: event.currentTarget.checked })}
        />
        Start Deskmate when I sign in
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={settings.checkForUpdates}
          onchange={(event) => change({ checkForUpdates: event.currentTarget.checked })}
        />
        Tell me when there's a new version
      </label>
      <p class="muted">
        Once a launch, Deskmate asks GitHub for its latest version, and Tompel says if there's a newer one. It's the
        only thing Deskmate ever sends, and GitHub sees your internet address when it does. Nothing is downloaded:
        you get new versions from the page he links to.
      </p>
      {#if version}
        <p class="muted">This is version {version}.</p>
      {/if}
    </section>
  {/if}

  <section aria-labelledby="look-heading" class="look">
    <h2 id="look-heading">This window's look</h2>
    <ThemeSwitcher {theme} />
    <PalettePicker {theme} />
  </section>

  <section aria-labelledby="about-heading" class="card">
    <h2 id="about-heading">About</h2>
    <p>
      Free and open source, with nothing to sign in to and nothing sent anywhere, unless you switch on the update
      check above. Tompel is from <strong>Felterra: Tall Order</strong>, where he and his friends take on a company
      clearing their forest.
    </p>
    <div class="buttons">
      <button onclick={() => openLink("tall-order")}>Play Felterra: Tall Order</button>
      <button onclick={() => openLink("source")}>Read the source</button>
    </div>
  </section>

  <section aria-labelledby="leave-heading" class="card">
    <h2 id="leave-heading">Putting Tompel away</h2>
    <p>
      Right-click him for his menu: <strong>Put Tompel away</strong> hides him until you open Deskmate again, and
      <strong>Quit Deskmate</strong> closes it. Opening Deskmate while it's running brings him back here; it never starts
      a second Tompel.
    </p>
    <div class="buttons">
      <button onclick={() => invoke("quit")}>Quit Deskmate</button>
    </div>
  </section>
</main>

<style>
  main {
    display: grid;
    gap: var(--space-6);
    padding: var(--space-6);
    max-width: 560px;
    margin: 0 auto;
  }

  header {
    display: flex;
    gap: var(--space-3);
    align-items: center;
  }

  header img {
    image-rendering: pixelated;
    border-radius: var(--radius-sm);
  }

  h1 {
    font-size: 18px;
    margin: 0;
  }

  h2 {
    font-size: 13px;
    margin: 0 0 var(--space-2);
  }

  p {
    margin: 0 0 var(--space-2);
  }

  .muted {
    color: var(--muted);
  }

  section {
    display: grid;
    gap: var(--space-2);
  }

  /* The theme switcher sizes itself to its options; a grid item would stretch it across. */
  .look {
    justify-items: start;
  }

  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    padding: var(--space-4);
  }

  .card.attention {
    border-color: var(--accent-edge);
  }

  pre {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    background: var(--elevated);
    border-radius: var(--radius-sm);
    user-select: all;
    overflow-x: auto;
  }

  button,
  select {
    font: inherit;
    color: var(--text);
    background: var(--elevated);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    padding: var(--space-1) var(--space-3);
    min-height: 28px;
  }

  button.primary {
    justify-self: start;
    background: var(--accent);
    color: var(--on-accent);
    border-color: transparent;
    font-weight: 600;
  }

  button.link {
    justify-self: start;
    background: none;
    border: none;
    padding: 0;
    min-height: 0;
    color: var(--text);
    text-decoration: underline;
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .segmented {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    padding: 2px;
    justify-self: start;
  }

  .segmented label {
    padding: var(--space-1) var(--space-3);
    border-radius: 4px;
    border: 1px solid transparent;
  }

  .segmented label.selected {
    background: var(--elevated);
    border-color: var(--accent-edge);
    font-weight: 600;
  }

  .segmented label:has(:focus-visible) {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }

  .segmented input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .check,
  .field {
    display: flex;
    gap: var(--space-2);
    align-items: center;
  }

  .check input {
    accent-color: var(--accent-edge);
    margin: 0;
  }
</style>
