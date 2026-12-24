/**
 * Draws the still pictures of the house (`assets/images/house-street.webp`,
 * `house-room.webp` and `house-council.webp`) that stand in until the drawing
 * is up, and where it can't be (`frapp/house/house.tsx`). Run it by hand after the drawing in
 * `packages/house-scene` changes, which `frapp/house/house-still.spec.ts`
 * tells you: `node scripts/house-stills.cjs`.
 */
const { createHash } = require("node:crypto");
const { writeFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { join } = require("node:path");
const { buildHousePage } = require("@repo/house-scene/build-page");
const { FRAPP_HOUSE } = require("@repo/house-scene/view");

const MOBILE = join(__dirname, "..");
/** A middling phone. Others show it cropped. */
const PHONE = { width: 402, height: 874 };
/** What the words take of it at the foot. `frapp/house/house-still.ts` has the same. */
const WORDS = 320;
const STILLS = [
  { file: "house-street.webp", view: FRAPP_HOUSE, bottom: WORDS },
  {
    file: "house-room.webp",
    view: { ...FRAPP_HOUSE, place: "room", light: 0.25 },
    bottom: WORDS,
  },
  {
    file: "house-council.webp",
    view: { ...FRAPP_HOUSE, place: "room", room: "council", light: 0.2 },
    bottom: WORDS,
  },
];

/** What the pictures are drawn from, as one short word: they are out of date once it changes. */
const stamp = () =>
  createHash("sha256")
    .update(buildHousePage())
    .update(JSON.stringify([PHONE, STILLS]))
    .digest("hex")
    .slice(0, 16);

async function draw(browser, { file, view, bottom }) {
  const page = await browser.newPage({
    viewport: PHONE,
    deviceScaleFactor: 2,
  });
  await page.addInitScript(() => {
    window.told = [];
    window.ReactNativeWebView = {
      postMessage: (message) => window.told.push(JSON.parse(message).type),
    };
  });
  await page.route("**/*", (route) =>
    route.fulfill({ contentType: "text/html", body: buildHousePage() }),
  );
  await page.goto("https://house.frapp.invalid/");
  await page.evaluate(
    ([shown, foot]) =>
      window.house(
        { type: "motion", reduced: true },
        { type: "frame", frame: { top: 62, right: 0, bottom: foot, left: 0 } },
        { type: "view", view: shown },
      ),
    [view, bottom],
  );
  await page.waitForFunction(() => window.told.includes("drawn"));
  const picture = await page.evaluate(() =>
    document.querySelector("canvas").toDataURL("image/webp", 0.82),
  );
  const bytes = Buffer.from(picture.split(",")[1], "base64");
  writeFileSync(join(MOBILE, "assets", "images", file), bytes);
  console.log(`${file} ${Math.round(bytes.length / 1024)} KB`);
  await page.close();
}

async function drawAll() {
  const { chromium } = createRequire(join(MOBILE, "..", "web", "package.json"))(
    "@playwright/test",
  );
  const browser = await chromium.launch();
  for (const still of STILLS) await draw(browser, still);
  await browser.close();
  writeFileSync(
    join(__dirname, "house-stills.json"),
    `${JSON.stringify({ stamp: stamp() }, null, 2)}\n`,
  );
}

module.exports = {
  stamp,
  still: { wide: PHONE.width, high: PHONE.height, words: WORDS },
};

if (require.main === module) void drawAll();
