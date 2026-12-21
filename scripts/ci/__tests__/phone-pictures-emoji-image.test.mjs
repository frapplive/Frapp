// The phone picture check serves the emoji images itself (#8446): the app
// must never fetch them from production while its pictures are taken.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { emojiImageFile, emojiImageRequest } from "../../phone-pictures/emoji-image.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

test("reads an emoji image's version and name from its path", () => {
  assert.deepEqual(emojiImageRequest("/emoji/16.0.0/2764.png"), { version: "16.0.0", name: "2764" });
  assert.deepEqual(emojiImageRequest("/emoji/16.0.0/1f64c-1f3fd.png"), { version: "16.0.0", name: "1f64c-1f3fd" });
});

test("any other path is not an emoji image", () => {
  for (const path of [
    "/v1/emoji/16.0.0/2764.png",
    "/emoji/16.0.0/2764.svg",
    "/emoji/16.0.0/NOTICE.txt",
    "/emoji/16.0.0/2764-.png",
    "/emoji/16.0.0/sub/2764.png",
    "/emoji/2764.png",
    "/emoji/16.0.0/..%2f..%2fpackage.png",
  ]) {
    assert.equal(emojiImageRequest(path), null, path);
  }
});

test("finds the installed file by the name web serves it under", () => {
  const installed = { version: "16.0.0", images: new Map([["2764", "2764-fe0f.png"]]), dir: "/pkg/img/google/64" };
  assert.equal(emojiImageFile({ version: "16.0.0", name: "2764" }, installed), "/pkg/img/google/64/2764-fe0f.png");
  // An emoji the set lacks, and another version's path, are 404s on the real
  // server too: the app then draws the system's glyph.
  assert.equal(emojiImageFile({ version: "16.0.0", name: "ffff" }, installed), null);
  assert.equal(emojiImageFile({ version: "15.1.0", name: "2764" }, installed), null);
});

test("the check's build fetches emoji images from the replay server, not production", () => {
  const ci = readFileSync(join(root, ".github/workflows/ci.yml"), "utf8");
  const job = ci.slice(ci.indexOf("\n  phone-pictures:\n"));
  const env = job.slice(0, job.indexOf("\n    steps:\n"));
  const api = env.match(/^ {6}EXPO_PUBLIC_API_URL: (\S+)$/m)?.[1];
  const web = env.match(/^ {6}EXPO_PUBLIC_APP_URL: (\S+)$/m)?.[1];
  assert.ok(api, "phone-pictures sets EXPO_PUBLIC_API_URL");
  // The emoji images are served on the replay server's API port.
  assert.equal(web, api);
});
