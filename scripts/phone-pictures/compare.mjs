#!/usr/bin/env node
/**
 * Compares the walk's pictures with the approved ones, pixel by pixel
 * (#8381). Decoded pixels, not file bytes, so a new PNG encoder on the runner
 * doesn't read as a changed screen.
 *
 *   node scripts/phone-pictures/compare.mjs <new pictures dir> <approved dir> <out dir>
 *
 * Writes to <out dir>:
 *   - every new or changed picture, under its own name (what to approve);
 *   - <name>.diff.png for a changed one: the approved picture dimmed, with
 *     the changed pixels in red;
 *   - report.md, a table for the job summary and the pull request.
 * Exits 1 when any picture is new, changed or missing, 0 when all match.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";

const [shotsDir, approvedDir, outDir] = process.argv.slice(2);
if (!shotsDir || !approvedDir || !outDir) {
  console.error("usage: compare.mjs <new pictures dir> <approved dir> <out dir>");
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });

const pngs = (dir) =>
  existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".png") && !f.endsWith(".diff.png")).sort() : [];
/**
 * The text cursor fades in and out, and nothing on the simulator stops it
 * (hiding it in the picture build hung the app under Maestro), so a field
 * with the cursor in it comes out a little different on each take. Two
 * things absorb that:
 *   - a screen with the cursor in it is taken three times (`<name>.png`,
 *     `<name>~2.png`, `<name>~3.png`) and may have more than one approved
 *     look (`<name>~<anything>.png`): any take equal to any look matches;
 *   - a difference that is only the cursor counts as the same: every changed
 *     pixel inside one strip at most CURSOR_WIDE wide and CURSOR_TALL tall
 *     (a line of text's height), and a fair share of them tinted blue like
 *     the cursor. A changed word or icon is wider than that, or not blue.
 */
const CURSOR_WIDE = 8;
const CURSOR_TALL = 48;
const lookOf = (file) => file.replace(/~[\w-]+\.png$/, ".png");
const allShots = pngs(shotsDir);
const fresh = allShots.filter((f) => lookOf(f) === f);
const takesOf = (name) => allShots.filter((f) => lookOf(f) === name);
const allApproved = pngs(approvedDir);
const approved = allApproved.filter((f) => lookOf(f) === f);
const looksOf = (name) => allApproved.filter((f) => lookOf(f) === name);
const read = (dir, file) => PNG.sync.read(readFileSync(path.join(dir, file)));

/** Changed pixels between two decoded pictures, and a picture marking them. */
function difference(a, b) {
  if (a.width !== b.width || a.height !== b.height) return { changed: Infinity, marked: null, cursorOnly: false };
  const marked = new PNG({ width: a.width, height: a.height });
  let changed = 0;
  let blue = 0;
  let [left, right, top, bottom] = [Infinity, -1, Infinity, -1];
  const tinted = (d, i) => d[i + 2] > d[i] + 40 && d[i + 2] > d[i + 1] + 20;
  for (let i = 0; i < a.data.length; i += 4) {
    const same =
      a.data[i] === b.data[i] &&
      a.data[i + 1] === b.data[i + 1] &&
      a.data[i + 2] === b.data[i + 2] &&
      a.data[i + 3] === b.data[i + 3];
    if (same) {
      marked.data[i] = a.data[i] >> 2;
      marked.data[i + 1] = a.data[i + 1] >> 2;
      marked.data[i + 2] = a.data[i + 2] >> 2;
    } else {
      changed += 1;
      const x = (i / 4) % a.width;
      const y = Math.floor(i / 4 / a.width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      if (tinted(a.data, i) || tinted(b.data, i)) blue += 1;
      marked.data[i] = 255;
      marked.data[i + 1] = 0;
      marked.data[i + 2] = 0;
    }
    marked.data[i + 3] = 255;
  }
  const cursorOnly =
    changed > 0 && right - left < CURSOR_WIDE && bottom - top < CURSOR_TALL && blue * 4 >= changed;
  return { changed, marked, cursorOnly };
}

const rows = [];
for (const name of fresh) {
  const now = PNG.sync.read(readFileSync(path.join(shotsDir, name)));
  if (!approved.includes(name)) {
    copyFileSync(path.join(shotsDir, name), path.join(outDir, name));
    rows.push({ name, verdict: "new" });
    continue;
  }
  const before = read(approvedDir, name);
  const { changed, marked } = difference(before, now);
  const looks = looksOf(name).map((look) => read(approvedDir, look));
  const anyMatch = takesOf(name)
    .map((take) => (take === name ? now : read(shotsDir, take)))
    .some((take) =>
      looks.some((look) => {
        const d = difference(look, take);
        return d.changed === 0 || d.cursorOnly;
      }),
    );
  if (anyMatch) {
    rows.push({ name, verdict: "same" });
    continue;
  }
  copyFileSync(path.join(shotsDir, name), path.join(outDir, name));
  if (marked) writeFileSync(path.join(outDir, name.replace(/\.png$/, ".diff.png")), PNG.sync.write(marked));
  rows.push({
    name,
    verdict: "changed",
    detail: Number.isFinite(changed) ? `${changed} pixels` : "size changed",
  });
}
for (const name of approved) if (!fresh.includes(name)) rows.push({ name, verdict: "missing" });

const report = [
  "| Picture | Result |",
  "| --- | --- |",
  ...rows.map((r) => `| ${r.name} | ${r.verdict}${r.detail ? ` (${r.detail})` : ""} |`),
].join("\n");
writeFileSync(path.join(outDir, "report.md"), `${report}\n`);
console.log(report);

if (!fresh.length) {
  console.log("\nThe walk took no pictures: nothing was checked.");
  process.exit(1);
}
const off = rows.filter((r) => r.verdict !== "same");
if (off.length) {
  console.log(`\n${off.length} of ${rows.length} pictures differ from the approved ones.`);
  process.exit(1);
}
console.log(`\nAll ${rows.length} pictures match the approved ones.`);
