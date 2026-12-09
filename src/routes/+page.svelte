<script lang="ts">
  // Tompel's window: a see-through canvas with him at his desk, and a speech bubble above him
  // when he has something to say.
  import { onMount } from "svelte";
  import { listen } from "@tauri-apps/api/event";
  import { cursorPosition, getCurrentWindow } from "@tauri-apps/api/window";
  import { draw, poseKey, WIDTH, HEIGHT } from "#lib/art/tompel.ts";
  import { drawEffects } from "#lib/art/effects.ts";
  import { Deskmate, MINUTE, SECOND } from "#lib/behavior.ts";
  import {
    getInputStatus,
    getSettings,
    onInputStatus,
    onSettingsChanged,
    openSettings,
    type InputStatus,
    type Settings,
  } from "#lib/settings.ts";

  /** His canvas: his own picture, with room above it for effects and his bubble. */
  const CANVAS_WIDTH = WIDTH;
  const CANVAS_HEIGHT = HEIGHT + 24;
  const SPRITE_TOP = 24;
  /** A stretch with nothing done this long counts as a break, and resets the reminder. */
  const BREAK_LENGTH = 5 * MINUTE;

  let canvas: HTMLCanvasElement;
  let settings = $state<Settings | null>(null);
  let inputStatus = $state<InputStatus>("starting");
  let bubble = $state<{ text: string; kind: "timer" | "break" | "permission" } | null>(null);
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
  let workStarted = Date.now();
  let lastWork = Date.now();

  function frame(key: string, pose: Parameters<typeof draw>[0]) {
    let image = frames.get(key);
    if (!image) {
      // A few hundred poses at most; start over rather than grow without end.
      if (frames.size > 400) frames.clear();
      image = new ImageData(draw(pose), WIDTH, HEIGHT);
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
    const key = poseKey(pose);
    const shake = reducedMotion.matches ? 0 : pose.shake;
    // Nothing moved: leave the picture as it is.
    if (key === lastKey && shake === lastShake && deskmate.effects.length === 0 && lastEffects === 0) return;
    lastKey = key;
    lastShake = shake;
    lastEffects = deskmate.effects.length;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    context.putImageData(frame(key, pose), shake, SPRITE_TOP);
    if (!reducedMotion.matches) drawEffects(context, deskmate.effects, time);
  }

  function tick() {
    const time = Date.now();
    now = time;
    render(time);
    checkTimers(time);
    setTimeout(tick, deskmate.frameDelay(time));
  }

  function checkTimers(time: number) {
    if (timerEnds !== null && time >= timerEnds) {
      timerEnds = null;
      bubble = { kind: "timer", text: "Time's up!" };
      deskmate.call(time, 4 * SECOND);
    }
    // Without seeing you type he can't tell work from a break, so he reminds you on the clock.
    // A reminder is worth more than his note about permission, which comes back after it.
    const minutes = settings?.breakReminderMinutes ?? 0;
    const working = inputStatus !== "listening" || time - lastWork < BREAK_LENGTH;
    if (minutes > 0 && (!bubble || bubble.kind === "permission") && time - workStarted >= minutes * MINUTE && working) {
      bubble = { kind: "break", text: `${minutes} minutes straight. Stretch with me?` };
      deskmate.call(time);
    }
  }

  function worked(time: number) {
    if (time - lastWork >= BREAK_LENGTH) workStarted = time;
    lastWork = time;
  }

  function dismiss() {
    if (bubble?.kind === "break") workStarted = Date.now();
    bubble = null;
  }

  // Dragging moves his window; a click without a drag pets him.
  let pressedAt: { x: number; y: number } | null = null;
  function onPointerDown(event: PointerEvent) {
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
    const bounds = canvas.getBoundingClientRect();
    const x = Math.floor(((event.clientX - bounds.left) / bounds.width) * CANVAS_WIDTH);
    const y = Math.floor(((event.clientY - bounds.top) / bounds.height) * CANVAS_HEIGHT) - SPRITE_TOP;
    const image = frames.get(lastKey);
    return !!image && y >= 0 && y < HEIGHT && image.data[(y * WIDTH + x) * 4 + 3] > 0;
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Enter" || event.key === " ") deskmate.pet(Date.now());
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
        const headX = position.x + size.width * (48 / CANVAS_WIDTH);
        const headY = position.y + size.height * ((SPRITE_TOP + 34) / CANVAS_HEIGHT);
        const reach = size.width * 0.4;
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
        worked(time);
        if (event.payload === "key" && settings?.reactToTyping) deskmate.key(time);
        if (event.payload === "click" && settings?.reactToClicks) deskmate.click(time);
        render(time);
      }),
      listen<number>("timer", (event) => {
        timerEnds = event.payload > 0 ? Date.now() + event.payload * MINUTE : null;
        if (bubble?.kind === "timer") bubble = null;
      }),
      onSettingsChanged((changed) => (settings = changed)),
      onInputStatus((status) => (inputStatus = status)),
    ];
    getSettings().then((loaded) => (settings = loaded));
    getInputStatus().then((status) => (inputStatus = status));
    tick();
    watchCursor();
    return () => unlisten.forEach((promise) => promise.then((stop) => stop()));
  });

  $effect(() => {
    if (inputStatus === "needs-permission" && !bubble) {
      bubble = { kind: "permission", text: "I can't see you typing yet. Right-click me for settings." };
    } else if (inputStatus === "listening" && bubble?.kind === "permission") {
      bubble = null;
    }
  });
</script>

<main
  class="desk"
  oncontextmenu={(event) => {
    event.preventDefault();
    openSettings();
  }}
>
  <!-- Read out when he calls, for anyone who can't see his bubble; the countdown stays quiet. -->
  <p class="announcement" role="status">{bubble && bubble.kind !== "permission" ? bubble.text : ""}</p>
  {#if bubble}
    <button class="bubble" onclick={dismiss} aria-label="{bubble.text} Dismiss">
      {bubble.text}
    </button>
  {:else if countdown}
    <p class="countdown" aria-live="off">{countdown}</p>
  {/if}
  <div
    class="tompel"
    role="button"
    tabindex="0"
    aria-label="Tompel, a fluffy black and white cat. Press to pet him, drag to move him, right-click for settings."
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onkeydown={onKeyDown}
  >
    <canvas bind:this={canvas} width={CANVAS_WIDTH} height={CANVAS_HEIGHT} aria-hidden="true"></canvas>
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

  /* Inside his window, which would cut off an outline drawn around it; dark and light, so it
     shows on any wallpaper. */
  .tompel:focus-visible {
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

  .countdown {
    padding: 2px 8px;
    border-radius: 999px;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
</style>
