// Runs Tompel's behavior through time without a screen.

import { test } from "node:test";
import assert from "node:assert/strict";
import { Deskmate, MINUTE, SECOND, SLEEP_AFTER } from "../src/lib/behavior.ts";

/** The same "random" numbers every run. */
function seeded(seed = 7) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

test("typing alternates paws, each pressing a key", () => {
  const tompel = new Deskmate(0, seeded());
  tompel.key(1000);
  const first = tompel.pose(1010);
  tompel.key(1200);
  const second = tompel.pose(1210);
  assert.deepEqual([first.leftPaw, first.rightPaw], ["down", "up"]);
  assert.deepEqual([second.leftPaw, second.rightPaw], ["up", "down"]);
  assert.deepEqual(first.look, [0, 1], "he watches the keys");
});

test("a paw lifts off its key after a moment, and both rest once typing stops", () => {
  const tompel = new Deskmate(0, seeded());
  tompel.key(1000);
  assert.equal(tompel.pose(1300).leftPaw, "rest");
  const after = tompel.pose(1000 + 2 * SECOND);
  assert.deepEqual([after.leftPaw, after.rightPaw], ["rest", "rest"]);
});

test("he falls asleep when nothing happens, and a key wakes him", () => {
  const tompel = new Deskmate(0, seeded());
  for (let time = 0; time < SLEEP_AFTER; time += 100) tompel.pose(time);
  assert.ok(tompel.asleep(SLEEP_AFTER));
  const sleeping = tompel.pose(SLEEP_AFTER + 2 * SECOND);
  assert.equal(sleeping.eyes, "closed");
  assert.ok(tompel.effects.some((effect) => effect.kind === "z"), "he snores");
  tompel.key(SLEEP_AFTER + 3 * SECOND);
  assert.ok(!tompel.asleep(SLEEP_AFTER + 3 * SECOND));
  assert.equal(tompel.pose(SLEEP_AFTER + 3 * SECOND + 50).eyes, "open");
});

test("left alone, he finds things to do", () => {
  const tompel = new Deskmate(0, seeded());
  const seen = new Set();
  for (let time = 0; time < 2 * MINUTE; time += 100) {
    const pose = tompel.pose(time);
    if (pose.leftPaw === "face") seen.add("groom");
    if (pose.mouth === "open") seen.add("yawn");
    if (pose.look[0] !== 0) seen.add("look around");
  }
  assert.ok(seen.size >= 2, `only ${[...seen].join(", ") || "nothing"} in two minutes`);
});

test("petting him makes him happy, and he calls when asked", () => {
  const tompel = new Deskmate(0, seeded());
  tompel.pet(500);
  assert.equal(tompel.pose(600).eyes, "happy");
  assert.ok(tompel.effects.some((effect) => effect.kind === "heart"));
  tompel.call(5000);
  tompel.pose(5000);
  assert.ok(tompel.effects.some((effect) => effect.kind === "note"));
});

test("effects run out", () => {
  const tompel = new Deskmate(0, seeded());
  tompel.pet(0);
  tompel.pose(10 * SECOND);
  assert.equal(tompel.effects.length, 0);
});
