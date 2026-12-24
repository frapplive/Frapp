/**
 * Draws the house behind the picture of an invite link: a chapter's street,
 * clear where its colour goes (`app/join-card/house-chapter.png`), Frapp's own
 * (`house-frapp.png`), and where the colour and the letters go in it
 * (`house.json`). `next/og` has no canvas to draw them on, so they are made
 * here, once. Run it by hand after the drawing in `packages/house-scene` or
 * the letters' font changes, which `app/join-card/house.spec.ts` tells you:
 * `node scripts/join-card.mjs`.
 */
/* global document, window -- what is evaluated in the browser. */
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { buildHouseCard } from "@repo/house-scene/build-card";

const here = dirname(fileURLToPath(import.meta.url));
const CARD = join(here, "..", "app", "join-card");
const FONT = join(here, "../../../packages/theme/fonts/Figtree-Letters.ttf");

/** 1200 by 630, laid out as on a computer: words down the left, and the house as big as fits beside them. */
const LAYOUT = {
  width: 800,
  height: 420,
  density: 1.5,
  unit: 1.15,
  frame: { top: 10, right: 10, bottom: 10, left: 330 },
};

/** Every letter the font has. */
const LETTERS = [
  ...characters(0x20, 0x7e),
  ...characters(0xc0, 0xff),
  ...characters(0x391, 0x3a9).filter((letter) => letter !== "\u03a2"),
];

function characters(from, to) {
  return Array.from({ length: to - from + 1 }, (_, i) =>
    String.fromCodePoint(from + i),
  );
}

/** What the pictures are drawn from, as one short word: they are out of date once it changes. */
export const stamp = () =>
  createHash("sha256")
    .update(buildHouseCard())
    .update(readFileSync(FONT))
    .update(JSON.stringify([LAYOUT, LETTERS]))
    .digest("hex")
    .slice(0, 16);

/** How wide each letter is at a size of 1. */
async function widths([font, letters]) {
  const face = new FontFace("Letters", `url(data:font/ttf;base64,${font})`);
  document.fonts.add(await face.load());
  const ctx = document.createElement("canvas").getContext("2d");
  ctx.font = "1000px Letters";
  return Object.fromEntries(
    letters.map((letter) => [letter, ctx.measureText(letter).width / 1000]),
  );
}

async function draw() {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent("<!doctype html>");
  await page.addScriptTag({ content: buildHouseCard() });
  const { chapter, frapp, parts } = await page.evaluate(
    (layout) => window.houseCard(layout),
    LAYOUT,
  );
  const wide = await page.evaluate(widths, [
    readFileSync(FONT).toString("base64"),
    LETTERS,
  ]);
  await browser.close();

  for (const [name, picture] of Object.entries({ chapter, frapp })) {
    const bytes = Buffer.from(picture.split(",")[1], "base64");
    writeFileSync(join(CARD, `house-${name}.png`), bytes);
    console.log(`house-${name}.png ${Math.round(bytes.length / 1024)} KB`);
  }
  const short = (key, value) =>
    typeof value === "number" ? Number(value.toFixed(3)) : value;
  writeFileSync(
    join(CARD, "house.json"),
    `${JSON.stringify({ stamp: stamp(), parts, wide }, short, 2)}\n`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await draw();
