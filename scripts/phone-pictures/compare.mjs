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
 * A screen with the text cursor in it blinks, and no iOS setting here stops
 * it, so such a screen is taken three times (`<name>.png`, `<name>~2.png`,
 * `<name>~3.png`) and may have more than one approved look: `<name>.png` and
 * `<name>~<anything>.png` in the approved folder (cursor drawn, cursor not).
 * The picture matches when any take equals any approved look.
 */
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
  if (a.width !== b.width || a.height !== b.height) return { changed: Infinity, marked: null };
  const marked = new PNG({ width: a.width, height: a.height });
  let changed = 0;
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
      marked.data[i] = 255;
      marked.data[i + 1] = 0;
      marked.data[i + 2] = 0;
    }
    marked.data[i + 3] = 255;
  }
  return { changed, marked };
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
    .some((take) => looks.some((look) => difference(look, take).changed === 0));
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
