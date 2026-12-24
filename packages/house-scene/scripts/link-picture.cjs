/**
 * Draws the little house on the card that stands for an invite link while its
 * founder writes what to say with it (`src/link-picture.ts`), into
 * `src/link-picture.json`. Run it by hand after the drawing changes, which
 * `src/link-picture.spec.ts` tells you: `node scripts/link-picture.cjs`.
 */
const { createHash } = require("node:crypto");
const { writeFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { join } = require("node:path");
const { buildHouseCard } = require("./build-card.cjs");

const PACKAGE = join(__dirname, "..");

/**
 * The top of the house, from its flag down, so its letters can be read this
 * small. A card shows as much of it as it is tall, at least `size.linkPicture`.
 */
const LAYOUT = {
  width: 72,
  height: 120,
  density: 3,
  unit: 0.828,
  frame: { top: -30, right: -119.52, bottom: -138, left: -139.68 },
};

/** What it is drawn from, as one short word: it is out of date once this changes. */
const stamp = () =>
  createHash("sha256")
    .update(buildHouseCard())
    .update(JSON.stringify(LAYOUT))
    .digest("hex")
    .slice(0, 16);

async function draw() {
  const { chromium } = createRequire(
    join(PACKAGE, "..", "..", "apps", "web", "package.json"),
  )("@playwright/test");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent("<!doctype html>");
  await page.addScriptTag({ content: buildHouseCard() });
  const { chapter, parts } = await page.evaluate(
    (layout) => window.houseCard(layout),
    LAYOUT,
  );
  await browser.close();

  const { width, height, density } = LAYOUT;
  // The door is under what the picture shows.
  const shown = parts.filter(({ box }) => box.y < height * density);
  const inPoints = (key, value) =>
    typeof value === "number" && key !== "shade"
      ? Number((value / density).toFixed(2))
      : value;
  writeFileSync(
    join(PACKAGE, "src", "link-picture.json"),
    `${JSON.stringify(
      {
        stamp: stamp(),
        width,
        height,
        parts: JSON.parse(JSON.stringify(shown, inPoints)),
        picture: chapter,
      },
      null,
      2,
    )}\n`,
  );
  console.log(`link-picture.json ${Math.round(chapter.length / 1024)} KB`);
}

module.exports = { stamp };

if (require.main === module) void draw();
