#!/usr/bin/env node

// Draws the console's mark as PNGs and writes them into `src/mark-raster.ts`.
//
// The mark is one SVG (`TAB_ICON` in src/http/pages.ts). Some places cannot
// draw an SVG: a browser asking for `/favicon.ico`, a phone's home screen, an
// MCP client listing the server. They are served these pictures, which are
// that SVG drawn at fixed sizes and kept as text, so the server needs no file
// beside it. The file records which SVG it was drawn from, and a test
// (pages.spec.ts) fails when `TAB_ICON` no longer matches, naming this script.
//
// Usage: node apps/console/scripts/draw-mark.mjs

import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { build } from "esbuild";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** `TAB_ICON` as the server serves it, read from the source that owns it. */
async function tabIcon() {
  const directory = mkdtempSync(join(tmpdir(), "console-mark-"));
  try {
    const outfile = join(directory, "pages.mjs");
    await build({ entryPoints: [join(root, "src/http/pages.ts")], bundle: true, platform: "node", format: "esm", outfile, logLevel: "silent" });
    const { TAB_ICON } = await import(pathToFileURL(outfile).href);
    if (typeof TAB_ICON !== "string" || !TAB_ICON.startsWith("<svg")) throw new Error("src/http/pages.ts exports no TAB_ICON.");
    return TAB_ICON;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** The SVG is 32 units wide, so this many dots an inch draws it at `size` dots without scaling a picture up. */
const draw = (svg, size, { solid = false } = {}) => {
  const drawn = sharp(Buffer.from(svg), { density: (72 * size) / 32 }).resize(size, size);
  // A picture that must have nothing see-through is written with no alpha at all, so nothing can read it as having some.
  return (solid ? drawn.removeAlpha() : drawn).png({ compressionLevel: 9 }).toBuffer();
};

const lines = (png) =>
  png
    .toString("base64")
    .match(/.{1,120}/g)
    .map((line) => `  "${line}"`)
    .join(" +\n");

const svg = await tabIcon();
// A phone paints black wherever a home-screen icon is see-through, then rounds the corners itself: that one is drawn square and full.
const square = svg.replace(' rx="10"', "");
if (square === svg) throw new Error("TAB_ICON no longer has the rounded corner this script squares off for the home-screen icon.");
const [small, large, touch] = await Promise.all([draw(svg, 48), draw(svg, 192), draw(square, 180, { solid: true })]);
if ((await sharp(touch).metadata()).hasAlpha) throw new Error("The home-screen icon came out with see-through dots.");

writeFileSync(
  join(root, "src/mark-raster.ts"),
  `/**
 * The console's mark as pictures made of dots, for the places that cannot
 * draw the SVG (\`TAB_ICON\` in http/pages.ts): a browser or a crawler asking for
 * \`/favicon.ico\`, a phone's home screen, and an MCP client showing the server
 * in a list. Kept here as text so the server needs no file beside it.
 *
 * Written by \`node apps/console/scripts/draw-mark.mjs\`. Do not edit it by
 * hand: when the mark changes, run that again.
 */

/** The sha256 of the \`TAB_ICON\` these were drawn from. A test compares it with today's. */
export const MARK_DRAWN_FROM = "${createHash("sha256").update(svg).digest("hex")}";

const PNG_48 =
${lines(small)};

const PNG_192 =
${lines(large)};

const PNG_TOUCH =
${lines(touch)};

/** How wide and tall \`MARK_PNG\` is, in dots. */
export const MARK_PNG_SIZE = 192;
export const MARK_PNG = Buffer.from(PNG_192, "base64");

/** The mark with square corners and nothing see-through, 180 dots: what a phone's home screen wants. */
export const MARK_TOUCH_PNG = Buffer.from(PNG_TOUCH, "base64");

/** An \`.ico\` holding one picture: the six-byte header, one sixteen-byte entry, then the PNG as it is. */
function icoOf(png: Buffer, size: number): Buffer {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2); // an icon, not a cursor
  head.writeUInt16LE(1, 4); // one picture
  head.writeUInt8(size, 6);
  head.writeUInt8(size, 7);
  head.writeUInt16LE(1, 10); // colour planes
  head.writeUInt16LE(32, 12); // bits a dot
  head.writeUInt32LE(png.length, 14);
  head.writeUInt32LE(head.length, 18); // where the picture starts
  return Buffer.concat([head, png]);
}

export const MARK_ICO = icoOf(Buffer.from(PNG_48, "base64"), 48);
`,
);
console.log(`Wrote src/mark-raster.ts: ${small.length}, ${large.length} and ${touch.length} bytes.`);
