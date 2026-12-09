// The little things drawn around Tompel: Zs rising while he sleeps, a heart when he's petted, a
// note when he calls, a spark where a key is hit. Each is a small stamp drawn as text, then given
// a dark outline so it shows on any wallpaper.

import { COLORS } from "./tompel.ts";
import { EFFECT_LIFETIME, type Effect, type EffectKind } from "../behavior.ts";

type Color = readonly [number, number, number];

const STAMPS: Record<EffectKind, { rows: string[]; fill: Record<string, Color> }> = {
  z: {
    rows: ["wwww", "..w.", ".w..", "w...", "wwww"],
    fill: { w: COLORS.white[2] },
  },
  heart: {
    rows: [".pp.pp.", "plppppp", "ppppppp", ".ppppp.", "..ppp..", "...p..."],
    fill: { p: COLORS.pink, l: COLORS.accent[2] },
  },
  note: {
    rows: ["..ww.", "..w.w", "..w..", "..w..", "www..", "www.."],
    fill: { w: COLORS.white[2] },
  },
  dust: {
    rows: [".ll.", "lddl", "dddd"],
    fill: { l: COLORS.dust[2], d: COLORS.dust[1] },
  },
};

interface Stamp {
  width: number;
  height: number;
  pixels: Uint8ClampedArray<ArrayBuffer>;
}

/** Turns a stamp's rows into pixels, one pixel of outline all round. */
function build(rows: string[], fill: Record<string, Color>): Stamp {
  const width = rows[0].length + 2;
  const height = rows.length + 2;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const filled = (x: number, y: number) => rows[y - 1]?.[x - 1] !== undefined && rows[y - 1][x - 1] !== ".";
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let color: Color | undefined;
      if (filled(x, y)) color = fill[rows[y - 1][x - 1]];
      else if ([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dx, dy]) => filled(x + dx, y + dy))) {
        color = COLORS.outline;
      }
      if (color) pixels.set([...color, 255], (y * width + x) * 4);
    }
  }
  return { width, height, pixels };
}

const built = Object.fromEntries(
  Object.entries(STAMPS).map(([kind, stamp]) => [kind, build(stamp.rows, stamp.fill)]),
) as Record<EffectKind, Stamp>;

/**
 * Where the effects go: on the big Tompel's canvas as they're given, or on the small one's, where
 * every place and distance is halved and its picture starts `top` rows down rather than 24.
 */
export interface Placement {
  small: boolean;
  top: number;
}
const BIG: Placement = { small: false, top: 24 };

/**
 * Draws every effect still running onto a canvas of Tompel's pixels. The stamps stay their own
 * size on the small Tompel: halved, they'd be gone.
 */
export function drawEffects(context: CanvasRenderingContext2D, effects: Effect[], now: number, placement = BIG) {
  const scale = placement.small ? 0.5 : 1;
  const x = (at: number) => at * scale;
  const y = (at: number) => (at - BIG.top) * scale + placement.top;
  for (const effect of effects) {
    const age = (now - effect.from) / EFFECT_LIFETIME[effect.kind];
    if (age < 0 || age >= 1) continue;
    if (effect.kind === "dust") {
      // A puff either side of the paw, blown outward, with a burst of lines above in a frenzy.
      const stamp = built.dust;
      const size = effect.big && !placement.small ? 2 : 1;
      const spread = Math.round((4 + age * (effect.big ? 10 : 6)) * scale);
      const top = Math.round(y(effect.y) - stamp.height * size - age * 2 * scale);
      blit(context, stamp, Math.round(x(effect.x) - spread - stamp.width * size), top, size);
      blit(context, stamp, Math.round(x(effect.x) + spread), top, size);
      if (effect.big && age < 0.6) {
        context.fillStyle = `rgb(${COLORS.white[2].join(" ")})`;
        for (const [dx, dy] of [[-6, -10], [0, -13], [6, -10]]) {
          context.fillRect(Math.round(x(effect.x) + dx * scale), Math.round(y(effect.y) + dy * scale), 1, placement.small ? 2 : 3);
        }
      }
      continue;
    }
    const stamp = built[effect.kind];
    // Zs and notes drift up and to the side; hearts float straight up.
    const drift = effect.kind === "heart" ? 0 : Math.round(age * 10 * scale);
    const rise = Math.round(age * (effect.kind === "z" ? 16 : 12) * scale);
    // A Z grows as it rises, the way a cartoon snore does; not on the small Tompel, where it would
    // be as big as his head.
    const size = effect.kind === "z" && age > 0.5 && !placement.small ? 2 : 1;
    blit(context, stamp, Math.round(x(effect.x) + drift), Math.round(y(effect.y) - rise), size);
  }
}

/** Draws only a stamp's solid pixels, each `size` pixels square, so what's underneath shows. */
function blit(context: CanvasRenderingContext2D, stamp: Stamp, left: number, top: number, size: number) {
  for (let row = 0; row < stamp.height; row++) {
    for (let column = 0; column < stamp.width; column++) {
      const at = (row * stamp.width + column) * 4;
      if (stamp.pixels[at + 3] === 0) continue;
      context.fillStyle = `rgb(${stamp.pixels[at]} ${stamp.pixels[at + 1]} ${stamp.pixels[at + 2]})`;
      context.fillRect(left + column * size, top + row * size, size, size);
    }
  }
}
