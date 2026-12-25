import { expect, test, type Page } from "@playwright/test";
import { SIGNED_IN, openScreen, useDemoSession } from "./signed-in";

/**
 * A menu (`frapp/ui/menu.tsx`) opens whole inside a phone-width window,
 * wherever its row is pressed, and at the pointer in a wide one (#6398).
 * The list a row opens (More, your status) takes the menu's place there, and
 * stands beside it in a wide one (#9039). Measured in a browser, since what
 * places it is the browser's own layout.
 */

const PHONE = { width: 375, height: 800 };
const WIDE = { width: 1440, height: 900 };
/** `demoIds` in `scripts/demo/seed-demo.mjs`: #general, and a message in it. */
const GENERAL = "/chat?channel=c0ffee00-0000-4000-8000-4000000000b2";
const MESSAGE = '[data-message-id="c0ffee00-0000-4000-8000-6000000000a1"]';

/** The one open menu's box, once it has finished opening. */
async function openMenu(page: Page) {
  const menu = page.getByRole("menu");
  await expect(menu).toHaveCount(1);
  await menu.evaluate((node) =>
    Promise.all(node.getAnimations().map((animation) => animation.finished)),
  );
  const box = await menu.boundingBox();
  if (!box) throw new Error("the menu isn't drawn");
  return box;
}

async function expectInside(page: Page, window: typeof PHONE) {
  const box = await openMenu(page);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(window.width);
  expect(box.y + box.height).toBeLessThanOrEqual(window.height);
}

/** Right-clicks the message `across` of its width, and says where. */
async function rightClickMessage(page: Page, across: number) {
  const row = page.locator(MESSAGE).last();
  await row.scrollIntoViewIfNeeded();
  const box = await row.boundingBox();
  if (!box) throw new Error("the message isn't drawn");
  const at = { x: box.x + box.width * across, y: box.y + box.height / 2 };
  await page.mouse.click(at.x, at.y, { button: "right" });
  return at;
}

test.describe("a menu stays in the window", () => {
  test.skip(
    !SIGNED_IN,
    "needs a signed-in chapter: APP_WALK=1 or FLOOR_SIGN_IN=1",
  );
  useDemoSession(test);

  test("a message's right-click menu at 375, from anywhere on its row", async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await openScreen(page, GENERAL);
    for (const across of [0.05, 0.5, 0.95]) {
      await rightClickMessage(page, across);
      await expectInside(page, PHONE);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toHaveCount(0);
    }
  });

  test("your own menu at 375", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await openScreen(page, GENERAL);
    await page.getByRole("button", { name: /, your menu/ }).click();
    await expectInside(page, PHONE);
  });

  test("the list a row opens takes the menu's place at 375", async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await openScreen(page, GENERAL);
    // By keyboard, with the pointer out of the way: a menu's focus follows a
    // pointer that rests on it.
    const step = async (name: RegExp) => {
      await page.mouse.move(0, 0);
      await page.getByRole("menuitem", { name }).press("Enter");
      // One menu still, inside the window, with its first choice ready.
      await expectInside(page, PHONE);
      await expect(
        page.getByRole("menuitem", { name: /^Back from/ }),
      ).toHaveCount(1);
      await expect(
        page.locator('[role^="menuitem"]:focus:not([data-back])'),
      ).toHaveCount(1);
    };
    await rightClickMessage(page, 0.5);
    await step(/^More$/);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menuitem", { name: /^More$/ })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);

    await page.getByRole("button", { name: /, your menu/ }).click();
    await step(/^(Online|Idle|Do Not Disturb|Invisible)/);
    await step(/^Do Not Disturb/);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);

    await page.getByRole("button", { name: /^Channels/ }).click();
    await page
      .getByRole("link", { name: /^general/ })
      .or(page.getByText("general", { exact: true }))
      .last()
      .click({ button: "right" });
    await step(/^Notifications/);
  });

  test("a list opened from a scrolled menu shows the way back", async ({
    page,
  }) => {
    // A phone on its side: the menu is taller than its room, and More is last.
    await page.setViewportSize({ width: 667, height: 375 });
    await openScreen(page, GENERAL);
    await rightClickMessage(page, 0.5);
    const menu = page.getByRole("menu");
    await menu.evaluate((node) => node.scrollTo(0, node.scrollHeight));
    await page.getByRole("menuitem", { name: /^More$/ }).click();
    await expect(
      page.getByRole("menuitem", { name: /^Back from/ }),
    ).toBeInViewport({ ratio: 1 });
  });

  test("a double click on More picks nothing from its list", async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await openScreen(page, GENERAL);
    await rightClickMessage(page, 0.5);
    const more = await page
      .getByRole("menuitem", { name: /^More$/ })
      .boundingBox();
    if (!more) throw new Error("More isn't drawn");
    const at = [more.x + 40, more.y + more.height / 2] as const;
    await page.mouse.click(...at, { clickCount: 1 });
    await page.waitForTimeout(150);
    await page.mouse.click(...at, { clickCount: 2 });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
      page.getByRole("menuitem", { name: /^Back from/ }),
    ).toHaveCount(1);
  });

  test("the list a row opens stands beside the menu at 1440", async ({
    page,
  }) => {
    await page.setViewportSize(WIDE);
    await openScreen(page, GENERAL);
    await rightClickMessage(page, 0.4);
    await page.getByRole("menuitem", { name: /^More$/ }).click();
    await expect(page.getByRole("menu")).toHaveCount(2);
  });

  test("a right-click menu opens at the pointer at 1440", async ({ page }) => {
    await page.setViewportSize(WIDE);
    await openScreen(page, GENERAL);
    const at = await rightClickMessage(page, 0.4);
    const box = await openMenu(page);
    // Radix sets the menu 2px beside the pointer.
    expect(Math.abs(box.x - at.x)).toBeLessThanOrEqual(4);
  });
});
