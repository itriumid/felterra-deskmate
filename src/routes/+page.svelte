<script lang="ts">
  // Tompel's window: a see-through canvas with him at his desk, and a speech bubble above him
  // when he has something to say.
  import { onMount } from "svelte";
  import { invoke } from "@tauri-apps/api/core";
  import { getVersion } from "@tauri-apps/api/app";
  import { listen } from "@tauri-apps/api/event";
  import { cursorPosition, getCurrentWindow } from "@tauri-apps/api/window";
  import { draw, drawSmall, poseKey, WIDTH, HEIGHT, SMALL_WIDTH, SMALL_HEIGHT, type Pose } from "#lib/art/tompel.ts";
  import { drawEffects } from "#lib/art/effects.ts";
  import { Deskmate, MINUTE, Reminders, SECOND, WAVE_LENGTH } from "#lib/behavior.ts";
  import { newerVersion } from "#lib/updates.ts";
  import {
    getInputStatus,
    getSettings,
    onInputStatus,
    onSettingsChanged,
    openLink,
    type InputStatus,
    type Settings,
  } from "#lib/settings.ts";

  /**
   * His canvas: his own picture, with room above it for effects. Big, it fills his window and his
   * bubble goes over the room above him; small, for the taskbar, it sits at the bottom of a
   * window with room of its own for the bubble.
   */
  const ARTS = {
    big: { width: WIDTH, height: HEIGHT, top: 24, draw: (pose: Pose) => draw(pose) },
    small: { width: SMALL_WIDTH, height: SMALL_HEIGHT, top: 12, draw: drawSmall },
  };

  let canvas: HTMLCanvasElement;
  let bubbleButton = $state<HTMLButtonElement | null>(null);
  /** Whether he was last reached with the keyboard, the only time his focus ring is drawn. */
  let keyboard = $state(false);
  let settings = $state<Settings | null>(null);
  const small = $derived(settings?.taskbarSize ?? false);
  const art = () => (small ? ARTS.small : ARTS.big);
  let inputStatus = $state<InputStatus>("starting");
  /** What he has to say. A note about permission or an update gives way to a reminder. */
  type Bubble = { text: string; kind: "timer" | "break" | "permission" | "update" | "goodbye" };
  let bubble = $state<Bubble | null>(null);
  // What he was saying when he began waving goodbye, to say again after, and which goodbye is the
  // last, so only its wave ending brings it back.
  let afterGoodbye: Bubble | null = null;
  let goodbyes = 0;
  let timerEnds = $state<number | null>(null);
  let now = $state(Date.now());

  const remaining = $derived(timerEnds === null ? null : Math.max(0, timerEnds - now));
  const countdown = $derived(
    remaining === null
      ? ""
      : `${Math.floor(remaining / MINUTE)}:${String(Math.floor((remaining % MINUTE) / SECOND)).padStart(2, "0")}`,
  );

  const deskmate = new Deskmate(Date.now());
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const frames = new Map<string, ImageData>();
  const reminders = new Reminders(Date.now());

  function frame(key: string, pose: Pose) {
    let image = frames.get(key);
    if (!image) {
      // A few hundred poses at most; start over rather than grow without end.
      if (frames.size > 400) frames.clear();
      const { width, height, draw } = art();
      image = new ImageData(draw(pose), width, height);
      frames.set(key, image);
    }
    return image;
  }

  let lastKey = "";
  let lastEffects = 0;
  let lastShake = 0;
  function render(time: number) {
    const pose = deskmate.pose(time);
    if (reducedMotion.matches) pose.tail = 0;
    // Waving without the swing: his paw stays up.
    if (reducedMotion.matches && deskmate.waving(time)) pose.rightPaw = "up";
    const { width, height, top } = art();
    const key = `${small ? "small" : "big"}|${poseKey(pose)}`;
    const shake = reducedMotion.matches ? 0 : pose.shake;
    // A new size: setting it clears the canvas, so he's drawn again whatever he's doing.
    if (canvas.width !== width || canvas.height !== height + top) {
      canvas.width = width;
      canvas.height = height + top;
      lastKey = "";
    }
    // Nothing moved: leave the picture as it is.
    if (key === lastKey && shake === lastShake && deskmate.effects.length === 0 && lastEffects === 0) return;
    lastKey = key;
    lastShake = shake;
    lastEffects = deskmate.effects.length;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.putImageData(frame(key, pose), shake, top);
    if (!reducedMotion.matches) drawEffects(context, deskmate.effects, time, { small, top });
  }

  function tick() {
    const time = Date.now();
    now = time;
    render(time);
    checkTimers(time);
    setTimeout(tick, deskmate.frameDelay(time));
  }

  function checkTimers(time: number) {
    const minutes = settings?.breakReminderMinutes ?? 0;
    const due = reminders.due(time, {
      breakMinutes: minutes,
      seesWork: inputStatus === "listening",
      // His note about permission or an update gives way to a reminder; permission's comes back after.
      calling: bubble !== null && bubble.kind !== "permission" && bubble.kind !== "update",
    });
    timerEnds = reminders.timerEnds;
    if (due === "timer") {
      bubble = { kind: "timer", text: "Time's up!" };
      deskmate.call(time, 4 * SECOND);
    } else if (due === "break") {
      bubble = { kind: "break", text: `${minutes} minutes straight. Stretch with me?` };
      deskmate.call(time);
    }
  }

  function dismiss() {
    if (bubble?.kind === "break") reminders.tookBreak(Date.now());
    if (bubble?.kind === "update") openLink("deskmate");
    bubble = null;
  }

  // Dragging moves his window; a click without a drag pets him.
  let pressedAt: { x: number; y: number } | null = null;
  function onPointerDown(event: PointerEvent) {
    keyboard = false;
    if (event.button !== 0) return;
    pressedAt = { x: event.clientX, y: event.clientY };
  }
  function onPointerMove(event: PointerEvent) {
    if (!pressedAt || !(event.buttons & 1)) return;
    if (Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y) > 3) {
      pressedAt = null;
      getCurrentWindow()
        .startDragging()
        .catch(() => {});
    }
  }
  function onPointerUp(event: PointerEvent) {
    if (!pressedAt) return;
    pressedAt = null;
    if (onTompel(event)) deskmate.pet(Date.now());
  }
  function onTompel(event: PointerEvent | MouseEvent) {
    return onTompelAt(event.clientX, event.clientY);
  }
  /** Whether a point in his window, in its own pixels, is on one of his. */
  function onTompelAt(clientX: number, clientY: number) {
    const { width, height, top } = art();
    const bounds = canvas.getBoundingClientRect();
    const x = Math.floor(((clientX - bounds.left) / bounds.width) * width) - lastShake;
    const y = Math.floor(((clientY - bounds.top) / bounds.height) * (height + top)) - top;
    const image = frames.get(lastKey);
    return !!image && x >= 0 && x < width && y >= 0 && y < height && image.data[(y * width + x) * 4 + 3] > 0;
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Enter" || event.key === " ") deskmate.pet(Date.now());
  }

  // His window is a rectangle, and he isn't: everywhere he hasn't drawn, clicks go through to
  // whatever's behind it. Windows and Linux would otherwise catch them on the whole rectangle.
  // So the window lets the pointer through until the cursor is over him or his bubble.
  let windowAt = { x: 0, y: 0, width: 1, height: 1 };
  let passingThrough = false;
  async function watchPointer() {
    let delay = 40;
    try {
      const cursor = await cursorPosition();
      const x = ((cursor.x - windowAt.x) / windowAt.width) * window.innerWidth;
      const y = ((cursor.y - windowAt.y) / windowAt.height) * window.innerHeight;
      const bubbleBounds = bubbleButton?.getBoundingClientRect();
      const over =
        pressedAt !== null ||
        onTompelAt(x, y) ||
        (!!bubbleBounds &&
          x >= bubbleBounds.left &&
          x < bubbleBounds.right &&
          y >= bubbleBounds.top &&
          y < bubbleBounds.bottom);
      await letThrough(!over);
      // Far from his window, nothing can change soon: look less often.
      const away = Math.max(-x, x - window.innerWidth, -y, y - window.innerHeight);
      if (away > window.innerWidth) delay = 200;
    } catch {
      // The cursor's position isn't always available, under Wayland for one: then his whole
      // window takes clicks, as it would without this.
      await letThrough(false).catch(() => {});
      delay = 1000;
    }
    setTimeout(watchPointer, delay);
  }
  async function letThrough(through: boolean) {
    if (through === passingThrough) return;
    await getCurrentWindow().setIgnoreCursorEvents(through);
    passingThrough = through;
  }
  async function trackWindow() {
    const current = getCurrentWindow();
    const [position, size] = await Promise.all([current.innerPosition(), current.innerSize()]);
    windowAt = { x: position.x, y: position.y, width: size.width || 1, height: size.height || 1 };
  }

  // Where the cursor is, from his head, every so often while he's awake and looking.
  async function watchCursor() {
    const time = Date.now();
    if (settings?.followCursor && !deskmate.asleep(time) && !deskmate.typing(time)) {
      try {
        const [cursor, position, size] = await Promise.all([
          cursorPosition(),
          getCurrentWindow().outerPosition(),
          getCurrentWindow().outerSize(),
        ]);
        // His head is in the middle of his canvas, a little under halfway down his picture.
        const { height, top } = art();
        const bounds = canvas.getBoundingClientRect();
        const ratio = size.width / window.innerWidth;
        const headX = position.x + (bounds.left + bounds.width / 2) * ratio;
        const headY = position.y + (bounds.top + ((top + height * 0.42) / (height + top)) * bounds.height) * ratio;
        const reach = bounds.width * ratio * 0.4;
        const direction = (from: number) => (Math.abs(from) < reach ? 0 : Math.sign(from));
        deskmate.lookAt([direction(cursor.x - headX), direction(cursor.y - headY)]);
      } catch {
        // The cursor's position isn't always available, under Wayland for one; he looks ahead.
      }
    } else if (!settings?.followCursor) {
      deskmate.lookAt([0, 0]);
    }
    setTimeout(watchCursor, 250);
  }

  onMount(() => {
    document.documentElement.classList.add("desk");
    const unlisten = [
      listen<"key" | "click">("activity", (event) => {
        const time = Date.now();
        reminders.worked(time);
        if (event.payload === "key" && settings?.reactToTyping) deskmate.key(time);
        if (event.payload === "click" && settings?.reactToClicks) deskmate.click(time);
        render(time);
      }),
      // He's about to be put away, or the app quits: the app waits for him to finish waving.
      // What he was saying comes back after, so a timer that's gone off is still there when he's
      // brought back, unless he's had something newer to say meanwhile. Only the last goodbye's
      // wave ending brings it back, and a goodbye during a goodbye keeps what the first saved.
      listen("goodbye", () => {
        const time = Date.now();
        const goodbye = ++goodbyes;
        if (bubble?.kind !== "goodbye") afterGoodbye = bubble;
        deskmate.wave(time);
        bubble = { kind: "goodbye", text: "Bye! See you soon." };
        render(time);
        setTimeout(() => {
          if (goodbye !== goodbyes) return;
          if (bubble?.kind === "goodbye") bubble = afterGoodbye;
          afterGoodbye = null;
        }, WAVE_LENGTH + 200);
      }),
      listen<number>("timer", (event) => {
        reminders.startTimer(Date.now(), event.payload);
        timerEnds = reminders.timerEnds;
        if (bubble?.kind === "timer") bubble = null;
        if (afterGoodbye?.kind === "timer") afterGoodbye = null;
      }),
      onSettingsChanged((changed) => (settings = changed)),
      getCurrentWindow().onMoved(() => void trackWindow()),
      getCurrentWindow().onResized(() => void trackWindow()),
      onInputStatus((status) => (inputStatus = status)),
    ];
    getSettings().then((loaded) => (settings = loaded));
    getInputStatus().then((status) => (inputStatus = status));
    tick();
    watchCursor();
    trackWindow().finally(watchPointer);
    return () => unlisten.forEach((promise) => promise.then((stop) => stop()));
  });

  // Once a launch, if it's switched on, and never from a development build.
  let askedForUpdates = false;
  $effect(() => {
    if (!settings?.checkForUpdates || askedForUpdates || import.meta.env.DEV) return;
    askedForUpdates = true;
    getVersion()
      .then((mine) => newerVersion(mine))
      .then((version) => {
        if (version && (!bubble || bubble.kind === "permission")) {
          bubble = { kind: "update", text: `Deskmate ${version} is out! Click to get it.` };
        }
      })
      .catch(() => {});
  });

  $effect(() => {
    if (inputStatus === "needs-permission" && !bubble) {
      bubble = { kind: "permission", text: "I can't see you typing yet. Right-click me for settings." };
    } else if (inputStatus === "listening" && bubble?.kind === "permission") {
      bubble = null;
    }
  });
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key === "Tab") keyboard = true;
  }}
/>

<main
  class="desk"
  class:keyboard
  class:small
  oncontextmenu={(event) => {
    event.preventDefault();
    invoke("show_pet_menu");
  }}
>
  <!-- Read out when he calls, for anyone who can't see his bubble; the countdown stays quiet. -->
  <p class="announcement" role="status">{bubble && bubble.kind !== "permission" ? bubble.text : ""}</p>
  {#if bubble}
    <button class="bubble" bind:this={bubbleButton} onclick={dismiss} aria-label="{bubble.text} Dismiss">
      {bubble.text}
    </button>
  {:else if countdown}
    <p class="countdown" aria-live="off">{countdown}</p>
  {/if}
  <div
    class="tompel"
    role="button"
    tabindex="0"
    aria-label="Tompel, a fluffy black and white cat. Press to pet him, drag to move him, right-click for his menu."
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onkeydown={onKeyDown}
  >
    <canvas bind:this={canvas} width={WIDTH} height={HEIGHT + 24} aria-hidden="true"></canvas>
  </div>
</main>

<style>
  .desk {
    position: relative;
    width: 100vw;
    height: 100vh;
    user-select: none;
    -webkit-user-select: none;
  }

  .tompel {
    width: 100%;
    height: 100%;
    outline: none;
    border-radius: 8px;
  }

  /* The taskbar size: his canvas, one screen pixel to each of his, at the bottom in the middle. */
  .small .tompel {
    position: absolute;
    bottom: 0;
    left: 50%;
    width: 48px;
    height: 52px;
    transform: translateX(-50%);
    border-radius: 4px;
  }

  /* Inside his window, which would cut off an outline drawn around it; dark and light, so it
     shows on any wallpaper. Only when he was reached with the keyboard: WebView2 counts a click
     on him as reason enough to draw it, and a box round a cat isn't what a click asked for. */
  .keyboard .tompel:focus-visible {
    box-shadow:
      inset 0 0 0 2px #f8f8fa,
      inset 0 0 0 4px #2b1d1a;
  }

  .announcement {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  canvas {
    display: block;
    width: 100%;
    height: 100%;
    image-rendering: pixelated;
  }

  /*
   * His bubble and countdown are drawn on the wallpaper, whatever it is, so they bring their own
   * colors: Tompel's outline and his white fur, not the theme's.
   */
  .bubble,
  .countdown {
    position: absolute;
    left: 50%;
    top: 2%;
    transform: translateX(-50%);
    margin: 0;
    color: #2b1d1a;
    background: #f8f8fa;
    border: 2px solid #2b1d1a;
    box-shadow: 0 2px 0 #2b1d1a;
    font: 700 12px/1.25 var(--font);
    text-align: center;
  }

  .bubble {
    width: 88%;
    padding: 6px 8px;
    border-radius: 4px;
    cursor: pointer;
  }

  .bubble::after {
    content: "";
    position: absolute;
    left: 46%;
    bottom: -8px;
    border: 6px solid transparent;
    border-top-color: #2b1d1a;
    border-bottom: 0;
  }

  .bubble:focus-visible {
    outline: 2px solid #2b1d1a;
    outline-offset: 2px;
  }

  /* Tiny: the same bubble, smaller, so it still fits his window. */
  @media (max-width: 120px) {
    .bubble {
      width: 98%;
      padding: 2px 4px;
      font-size: 9px;
    }

    .countdown {
      font-size: 10px;
    }
  }

  .countdown {
    padding: 2px 8px;
    border-radius: 999px;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
</style>
