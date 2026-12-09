// The update check's reading of versions and of GitHub's answer, without the network.

import { test } from "node:test";
import assert from "node:assert/strict";
import { LATEST, newer, newerVersion } from "../src/lib/updates.ts";

test("versions compare by number, not by text", () => {
  assert.ok(newer("0.1.0", "v0.2.0"));
  assert.ok(newer("0.9.0", "0.10.0"));
  assert.ok(newer("1.2.3", "1.2.4"));
  assert.ok(!newer("0.2.0", "v0.2.0"));
  assert.ok(!newer("0.3.0", "v0.2.9"));
});

test("anything that isn't a version is never newer", () => {
  assert.ok(!newer("0.1.0", "latest"));
  assert.ok(!newer("0.1.0", "v1.0.0-beta"));
  assert.ok(!newer("dev", "v9.9.9"));
});

const answering = (status, body) => async (url) => {
  assert.equal(url, LATEST);
  return new Response(JSON.stringify(body), { status });
};

test("a newer release is told, as its version", async () => {
  assert.equal(await newerVersion("0.1.0", answering(200, { tag_name: "v0.2.0" })), "0.2.0");
});

test("the same release, a refusal or a strange answer tells nothing", async () => {
  assert.equal(await newerVersion("0.2.0", answering(200, { tag_name: "v0.2.0" })), null);
  assert.equal(await newerVersion("0.1.0", answering(403, { message: "rate limited" })), null);
  assert.equal(await newerVersion("0.1.0", answering(200, { tag_name: 2 })), null);
  assert.equal(await newerVersion("0.1.0", answering(200, null)), null);
  assert.equal(await newerVersion("0.1.0", async () => { throw new TypeError("offline"); }), null);
});
