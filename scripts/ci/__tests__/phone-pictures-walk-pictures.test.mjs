// Which pictures the phone picture check compares (#8381, #8446): the walk's
// own takeScreenshot steps, never what Maestro leaves beside them.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { walkPictures } from "../../phone-pictures/walk-pictures.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const flow = readFileSync(join(root, "apps/mobile/pictures/flow.yaml"), "utf8");

test("reads the names of takeScreenshot steps, nested or not, in order", () => {
  const names = walkPictures(
    [
      "- runFlow:",
      "    commands:",
      "      - takeScreenshot: welcome-back",
      "- takeScreenshot: channel",
      '- takeScreenshot: "composer-keyboard-up~2" # the cursor blinks',
      "# - takeScreenshot: commented-out",
      "- tapOn: takeScreenshot",
    ].join("\n"),
  );
  assert.deepEqual(names, ["welcome-back", "channel", "composer-keyboard-up~2"]);
});

test("reads every takeScreenshot step the real walk has", () => {
  // A step written another way (Maestro also takes `takeScreenshot:` with a
  // `path:` under it) would be dropped without a word: this fails instead.
  const steps = flow.split("\n").filter((line) => /^\s*-\s*takeScreenshot\b/.test(line));
  assert.ok(steps.length > 0);
  assert.equal(walkPictures(flow).length, steps.length);
});

test("the walk takes every approved picture", () => {
  const names = new Set(walkPictures(flow));
  const approved = readdirSync(join(root, "apps/mobile/pictures/approved"))
    .filter((f) => f.endsWith(".png"))
    .map((f) => f.replace(/~[\w-]+\.png$/, ".png").replace(/\.png$/, ""));
  for (const name of approved) assert.ok(names.has(name), `${name}.png is approved but the walk never takes it`);
});

test("Maestro's picture of a failed step, and the zz- pictures, are not the walk's", () => {
  const names = new Set(walkPictures(flow));
  for (const other of ["step-012-assertCondition-marcus.ellison@example.c", "zz-first-go-stopped", "zz-when-it-stopped"]) {
    assert.equal(names.has(other), false, other);
  }
});
