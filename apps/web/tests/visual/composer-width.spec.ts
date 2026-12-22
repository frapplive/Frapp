import { expect, test, type Page } from "@playwright/test";

import { SIGNED_IN, openScreen, useDemoSession } from "./signed-in";

/**
 * The chat message box keeps room for the words however narrow it is, and
 * cuts none of them off as the window changes width (#8151, #8605). Measured
 * in a browser, since both faults were ones of layout: at 390 the tools left
 * the words 42px, and a box sized at 1440 kept its height at 420.
 */

/** The least the words get, from #8151. */
const WORDS_FLOOR = 160;
/** `demoIds` in `scripts/demo/seed-demo.mjs`: #general, and a message in it. */
const GENERAL = "c0ffee00-0000-4000-8000-4000000000b2";
const MESSAGE = "c0ffee00-0000-4000-8000-6000000000a1";
const WORDS = "Photos from the lake house, and who is driving on Sunday";

const field = (page: Page) => page.locator('[data-part="box"] textarea').last();

const measured = (page: Page) =>
  field(page).evaluate((node) => ({
    words: node.clientWidth,
    cutOff: node.scrollHeight - node.clientHeight,
  }));

test.describe("the chat message box at every width", () => {
  test.skip(
    !SIGNED_IN,
    "needs a signed-in chapter: APP_WALK=1 or FLOOR_SIGN_IN=1",
  );
  useDemoSession(test);

  for (const { name, width, route } of [
    {
      name: "a phone-width window",
      width: 375,
      route: `/chat?channel=${GENERAL}`,
    },
    {
      name: "a thread beside its channel",
      width: 1440,
      route: `/chat?channel=${GENERAL}&thread=${MESSAGE}`,
    },
  ]) {
    test(`${name} leaves the words ${WORDS_FLOOR}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await openScreen(page, route);
      await field(page).fill(WORDS);
      await expect
        .poll(async () => (await measured(page)).words)
        .toBeGreaterThanOrEqual(WORDS_FLOOR);
      await expect.poll(async () => (await measured(page)).cutOff).toBe(0);
    });
  }

  test("opening a pane beside a draft cuts no line off", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 844 });
    await openScreen(page, `/chat?channel=${GENERAL}`);
    // Members is open beside a channel from the start at this width.
    const members = page.getByRole("button", { name: "Members" }).first();
    if ((await members.getAttribute("aria-pressed")) === "true") {
      await members.click();
      await expect(members).toHaveAttribute("aria-pressed", "false");
    }
    // Fits the channel's box alone, and not the narrower one beside a pane.
    await field(page).fill(`${WORDS}, and the coolers for the bus`);
    const before = (await measured(page)).words;
    // The one box there is until the pane opens, so the channel's own.
    const box = page.locator('[data-part="box"] textarea').first();
    await members.click();
    const read = () =>
      box.evaluate((node) => ({
        words: node.clientWidth,
        cutOff: node.scrollHeight - node.clientHeight,
      }));
    await expect.poll(async () => (await read()).words).toBeLessThan(before);
    await expect.poll(async () => (await read()).cutOff).toBe(0);
  });

  test("narrowing the window cuts no line off", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 844 });
    await openScreen(page, `/chat?channel=${GENERAL}`);
    await field(page).fill(WORDS);
    for (const width of [420, 375, 720, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await expect
        .poll(async () => (await measured(page)).cutOff, {
          message: `words cut off at ${width}`,
        })
        .toBe(0);
    }
  });
});
