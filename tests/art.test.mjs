// Checks Tompel's drawing: every pose draws, only in his own colors, with an outline all round
// him, and his face stays symmetric apart from the patch he's named for.

import { test } from "node:test";
import assert from "node:assert/strict";
import { COLORS, draw, poseKey, RESTING, WIDTH, HEIGHT } from "../src/lib/art/tompel.ts";

const palette = new Set(
  Object.values(COLORS)
    .flatMap((color) => (Array.isArray(color[0]) ? color : [color]))
    .map((color) => color.join(",")),
);

const PAWS = ["rest", "lift", "up", "down", "face"];
const poses = [];
for (const leftPaw of PAWS) {
  for (const eyes of ["open", "half", "closed", "happy"]) {
    for (const mouth of ["closed", "open", "tongue"]) {
      poses.push({ ...RESTING, leftPaw, rightPaw: PAWS[(PAWS.indexOf(leftPaw) + 1) % PAWS.length], eyes, mouth });
    }
  }
}
for (const ears of ["up", "flat", "twitch"]) {
  for (const tail of [-1, 0, 1]) poses.push({ ...RESTING, ears, tail, head: 3, look: [1, -1] });
}

test("every pose draws in Tompel's colors only", () => {
  for (const pose of poses) {
    const image = draw(pose);
    assert.equal(image.length, WIDTH * HEIGHT * 4);
    for (let at = 0; at < image.length; at += 4) {
      if (image[at + 3] === 0) continue;
      assert.equal(image[at + 3], 255, "no half-clear pixels");
      const color = `${image[at]},${image[at + 1]},${image[at + 2]}`;
      assert.ok(palette.has(color), `${color} isn't one of his colors, in ${poseKey(pose)}`);
    }
  }
});

test("his fur never touches the clear background without an outline", () => {
  const fur = new Set([...COLORS.white, ...COLORS.black].map((color) => color.join(",")));
  for (const pose of poses) {
    const image = draw(pose);
    const clear = (x, y) => x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT || image[(y * WIDTH + x) * 4 + 3] === 0;
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const at = (y * WIDTH + x) * 4;
        if (!fur.has(`${image[at]},${image[at + 1]},${image[at + 2]}`) || image[at + 3] === 0) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          assert.ok(!clear(x + dx, y + dy), `bare fur at ${x},${y} in ${poseKey(pose)}`);
        }
      }
    }
  }
});

test("his face is symmetric, but for his patch", () => {
  const image = draw(RESTING, ["head"]);
  let differences = 0;
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < 48; x++) {
      const mirrored = 95 - x;
      const [left, right] = [(y * WIDTH + x) * 4, (y * WIDTH + mirrored) * 4];
      const same = [0, 1, 2, 3].every((channel) => image[left + channel] === image[right + channel]);
      // Shading comes from the top left, so only the outline's shape is compared.
      const outline = (at) => image[at] === COLORS.outline[0] && image[at + 1] === COLORS.outline[1];
      if (!same && outline(left) !== outline(right)) differences++;
    }
  }
  assert.ok(differences <= 14, `${differences} outline pixels differ side to side`);
});

test("poses that look the same share a key", () => {
  assert.equal(poseKey({ ...RESTING, tail: 0.01 }), poseKey(RESTING));
  assert.notEqual(poseKey({ ...RESTING, eyes: "closed" }), poseKey(RESTING));
});
