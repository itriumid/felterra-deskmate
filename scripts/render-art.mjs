// Draws Tompel out to image files: sheets of his poses to look over, big (art/poses.png) and small
// for the taskbar (art/poses-small.png), and the app icon's source (art/icon.png), which
// `pnpm tauri icon art/icon.png` turns into every size.
// Run it with `pnpm art`.

import { mkdirSync } from "node:fs";
import { draw, drawSmall, RESTING, WIDTH, HEIGHT, SMALL_WIDTH, SMALL_HEIGHT } from "../src/lib/art/tompel.ts";
import { writePng } from "./png.mjs";

const output = new URL("../art/", import.meta.url);
mkdirSync(output, { recursive: true });

const poses = [
  {},
  { leftPaw: "rest", rightPaw: "lift", eyes: "happy" },
  { leftPaw: "down", rightPaw: "up", look: [0, 1], head: 1 },
  { leftPaw: "up", rightPaw: "down", ears: "flat", mouth: "open", head: 1 },
  { look: [1, -1], ears: "twitch", tail: -0.8 },
  { eyes: "happy", mouth: "open", tail: 0.5 },
  { leftPaw: "face", eyes: "closed", mouth: "tongue" },
  { eyes: "closed", mouth: "open", ears: "flat", head: 1 },
  { eyes: "closed", head: 3, ears: "flat", tail: 0.6 },
].map((pose) => ({ ...RESTING, ...pose }));

/** Lays poses out three to a row, each drawn by `drawPose` at `width` by `height`. */
function sheetOf(drawPose, width, height) {
  const columns = 3;
  const rows = Math.ceil(poses.length / columns);
  const sheetWidth = width * columns;
  const sheetHeight = height * rows;
  const sheet = new Uint8ClampedArray(sheetWidth * sheetHeight * 4);
  poses.forEach((pose, index) => {
    const image = drawPose(pose);
    const left = (index % columns) * width;
    const top = Math.floor(index / columns) * height;
    for (let y = 0; y < height; y++) {
      sheet.set(image.subarray(y * width * 4, (y + 1) * width * 4), ((top + y) * sheetWidth + left) * 4);
    }
  });
  return [sheetWidth, sheetHeight, sheet];
}
writePng(new URL("poses.png", output), ...sheetOf(draw, WIDTH, HEIGHT), 4, [96, 118, 150]);
writePng(new URL("poses-small.png", output), ...sheetOf(drawSmall, SMALL_WIDTH, SMALL_HEIGHT), 8, [96, 118, 150]);

// The icon: his head on a pastel pink tile, 64 of his pixels across, each 16 screen pixels.
const size = 64;
const icon = new Uint8ClampedArray(size * size * 4);
const radius = 14;
for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
    const cornerX = Math.max(radius - x - 0.5, x + 0.5 - (size - radius), 0);
    const cornerY = Math.max(radius - y - 0.5, y + 0.5 - (size - radius), 0);
    if (cornerX ** 2 + cornerY ** 2 <= radius ** 2) icon.set([254, 191, 202, 255], (y * size + x) * 4);
  }
}
const head = draw(RESTING, ["ears", "head"]);
const [fromX, fromY, toX, toY] = [16, 4, 80, 48];
const [offsetX, offsetY] = [Math.round((size - (toX - fromX)) / 2), Math.round((size - (toY - fromY)) / 2) + 2];
for (let y = fromY; y < toY; y++) {
  for (let x = fromX; x < toX; x++) {
    const source = (y * WIDTH + x) * 4;
    if (head[source + 3] === 0) continue;
    icon.set(head.subarray(source, source + 4), ((y - fromY + offsetY) * size + (x - fromX + offsetX)) * 4);
  }
}
writePng(new URL("icon.png", output), size, size, icon, 16);
console.log("Drew art/poses.png, art/poses-small.png and art/icon.png");
