// Runs Tompel's behavior through time without a screen.

import { test } from "node:test";
import assert from "node:assert/strict";
import { Deskmate, MINUTE, SECOND, SLEEP_AFTER } from "../src/lib/behavior.ts";

/** The same "random" numbers every run. */
function seeded(seed = 7) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

/** Types `count` keys starting at `from`, evenly at `perSecond`, and returns when the last went down. */
function type(tompel, from, count, perSecond) {
  let time = from;
  for (let i = 0; i < count; i++) {
    time = from + (i * SECOND) / perSecond;
    tompel.key(time);
  }
  return time;
}

test("slow typing kneads, contentedly", () => {
  const tompel = new Deskmate(0, seeded());
  const last = type(tompel, 1000, 2, 1.5);
  assert.equal(tompel.typingStyle(last), "knead");
  const pose = tompel.pose(last + 10);
  assert.deepEqual([pose.leftPaw, pose.rightPaw].sort(), ["lift", "rest"]);
  assert.equal(pose.eyes, "happy");
  assert.ok(!tompel.effects.some((effect) => effect.kind === "dust"), "kneading raises no dust");
});

test("ordinary typing stomps, paws taking turns, with dust", () => {
  const tompel = new Deskmate(0, seeded());
  const last = type(tompel, 1000, 5, 4);
  assert.equal(tompel.typingStyle(last), "stomp");
  const first = tompel.pose(last + 10);
  tompel.key(last + 250);
  const second = tompel.pose(last + 260);
  assert.ok(first.leftPaw === "down" || first.rightPaw === "down");
  assert.notEqual(first.leftPaw, second.leftPaw, "the other paw comes down next");
  assert.deepEqual(first.look, [0, 1], "he watches his paws");
  assert.ok(tompel.effects.some((effect) => effect.kind === "dust" && !effect.big));
});

test("fast typing sends him into a frenzy", () => {
  const tompel = new Deskmate(0, seeded());
  const last = type(tompel, 1000, 10, 10);
  assert.equal(tompel.typingStyle(last), "frenzy");
  const pose = tompel.pose(last + 10);
  assert.equal(pose.ears, "flat");
  assert.equal(pose.mouth, "open");
  assert.notEqual(pose.shake, 0);
  assert.ok(tompel.effects.some((effect) => effect.kind === "dust" && effect.big));
});

test("a paw comes back up after a moment, and both rest once typing stops", () => {
  const tompel = new Deskmate(0, seeded());
  const last = type(tompel, 1000, 5, 4);
  const pose = tompel.pose(last + 200);
  assert.ok(pose.leftPaw !== "down" && pose.rightPaw !== "down");
  const after = tompel.pose(last + 2 * SECOND);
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
