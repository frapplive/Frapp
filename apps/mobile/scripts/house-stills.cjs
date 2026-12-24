/**
 * Draws the still pictures of the house (`assets/images/house-street.webp`,
 * `house-short.webp`, `house-room.webp` and `house-council.webp`) that stand in until the
 * drawing is up, and where it can't be (`frapp/house/house.tsx`), and the light inside the door
 * (`house-light.webp`) that is over the app while Android opens it
 * (`frapp/house/door-light.tsx`). Run it by hand after the drawing in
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
const MADE = join(MOBILE, "frapp", "house", "house-stills.json");
/**
 * A middling phone, and what is left free of it for the house. The street has
 * more sky over it than a phone has. A short phone's is drawn as sign-in leaves
 * it: the moon hangs lower there, by the top of the screen and not the house.
 */
const { still: STILL } = require(MADE);
const STILLS = [
  { file: "house-street.webp", view: FRAPP_HOUSE, ...STILL.street },
  { file: "house-short.webp", view: FRAPP_HOUSE, ...STILL.short },
  {
    file: "house-room.webp",
    view: { ...FRAPP_HOUSE, place: "room", light: 0.25 },
    ...STILL.room,
  },
  {
    file: "house-council.webp",
    view: { ...FRAPP_HOUSE, place: "room", room: "council", light: 0.2 },
    ...STILL.room,
  },
  {
    file: "house-light.webp",
    view: { ...FRAPP_HOUSE, place: "through" },
    ...STILL.light,
  },
];

/** What the pictures are drawn from, as one short word: they are out of date once it changes. */
const stamp = () =>
  createHash("sha256")
    .update(buildHousePage())
    .update(JSON.stringify([STILL.wide, STILLS]))
    .digest("hex")
    .slice(0, 16);

async function draw(browser, { file, view, high, top, bottom }) {
  const page = await browser.newPage({
    viewport: { width: STILL.wide, height: high },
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
    ([shown, frame]) =>
      window.house(
        { type: "motion", reduced: true },
        { type: "frame", frame },
        { type: "view", view: shown },
      ),
    [view, { top, right: 0, bottom, left: 0 }],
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
    MADE,
    `${JSON.stringify({ stamp: stamp(), still: STILL }, null, 2)}\n`,
  );
}

module.exports = { stamp };

if (require.main === module) void drawAll();
