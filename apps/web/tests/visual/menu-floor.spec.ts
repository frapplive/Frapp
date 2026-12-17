import { expect, test, type Locator, type Page } from "@playwright/test";
import { signInAsDemoPresident } from "./demo-sign-in";

/**
 * A menu, and a submenu, stays inside a 375px screen (#6350, #6363, #6398).
 *
 * At phone widths a submenu opens inside its menu, in place of the menu's
 * rows, under a Back row (`MENU_IN_PLACE_QUERY` in
 * `components/ui/menu-drill.tsx`), in every dropdown and right-click menu. A
 * submenu beside the menu used to open half past the screen's edge, because
 * Radix flips a submenu left or right but never below, and at 375px neither
 * side had room. `responsive-floor.spec.ts` can't see that: the menu is a
 * portal, so the page itself never scrolls sideways.
 *
 * Measured on the Filter menu on Directory and the account menu's Status and
 * Do Not Disturb, the two dropdowns with submenus; the chat rail's
 * right-click menu draws the same primitive (`ui/context-menu.tsx`).
 *
 * **Signed in only.** Without a session neither menu is drawn, so CI's
 * sessionless harness skips this; `filter-menu.spec.tsx`,
 * `account-menu.spec.tsx` and `channel-row-menu.spec.tsx` pin the behaviour
 * there. Run it against the demo seed (the stack, the seed, the API and the
 * web app up, as `app-walk.spec.ts`'s header says), from `apps/web`:
 *
 *   PLAYWRIGHT_BASE_URL=http://localhost:3000 MENU_FLOOR_SIGN_IN=1 \
 *     npx playwright test menu-floor
 *
 * It fails on the submenu this replaced: two menus, the second off the edge.
 *
 * A right-click or long-press menu opens below the press at phone widths and
 * slides sideways onto the screen (`ui/context-menu.tsx`, #6398). Beside the
 * press, where it opens on a wide screen, a 220px menu fit on neither side of
 * a press mid-screen and ran up to 34px past the edge. The chat rail's row
 * menu and a `RowMenu` row's are measured from presses across the row, and
 * the wide screen's from one press, which the menu's corner should still
 * meet. A right-click and a long-press open the menu from the same point.
 *
 * Deliberately NOT a screenshot: it compares integers.
 */

const FLOOR = 375;
/** The gap a phone's right-click menu keeps from the screen's edges. */
const PHONE_MENU_EDGE = 8;
const SIGN_IN = process.env.MENU_FLOOR_SIGN_IN === "1";
/** Each open menu's edges, in CSS pixels. */
function menuEdges(page: Page) {
  return page.locator('[role="menu"]').evaluateAll((menus) =>
    menus.map((menu) => {
      const box = menu.getBoundingClientRect();
      return {
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
      };
    }),
  );
}

test.describe("a submenu holds a 375px screen", () => {
  test.skip(!SIGN_IN, "needs a signed-in chapter: MENU_FLOOR_SIGN_IN=1");

  // A dev server compiles each route on its first visit.
  test.setTimeout(120_000);

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: FLOOR, height: 800 });
    await signInAsDemoPresident(page);
  });

  test("a filter's options open inside the screen on Directory", async ({
    page,
  }) => {
    await page.goto("/members");
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveURL(/\/members/);
    await dismissDialogs(page);

    await page.locator("[data-filter-menu-trigger]:visible").first().click();
    await page.getByRole("menuitem").first().click();
    await expect(page.getByRole("menuitemradio").first()).toBeVisible();

    await expectOneMenuOnScreen(page);
  });

  test("Status and Do Not Disturb open inside the screen", async ({ page }) => {
    await page.goto("/members");
    await page.waitForLoadState("networkidle");
    await dismissDialogs(page);

    // Below lg the sidebar, and the account menu at its foot, is a drawer.
    await page
      .getByRole("button", { name: /open menu|open navigation/i })
      .first()
      .click();
    await page
      .getByRole("button", { name: /^account menu/i })
      .first()
      .click();
    await page.getByRole("menuitem").first().click();
    await expect(
      page.getByRole("menuitem", { name: "Back from Status" }),
    ).toBeVisible();
    await expectOneMenuOnScreen(page);

    await page.getByRole("menuitem", { name: /do not disturb/i }).click();
    await expect(
      page.getByRole("menuitem", { name: /for 1 hour/i }),
    ).toBeVisible();
    await expectOneMenuOnScreen(page);
  });
});

test.describe("a right-click menu holds a 375px screen", () => {
  test.skip(!SIGN_IN, "needs a signed-in chapter: MENU_FLOOR_SIGN_IN=1");
  test.setTimeout(120_000);

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: FLOOR, height: 800 });
    await signInAsDemoPresident(page);
  });

  test("a chat rail row's menu opens inside the screen", async ({ page }) => {
    await page.goto("/chat");
    await page.waitForLoadState("networkidle");
    await dismissDialogs(page);
    // At phone widths /chat opens a channel; its back button shows the rail.
    await page.getByRole("button", { name: "Back to channels" }).click();

    const row = page.getByRole("button", { name: /announcements/i }).first();
    await expectMenusOnScreen(page, row);
  });

  test("a RowMenu row's menu opens inside the screen", async ({ page }) => {
    await page.goto("/documents");
    await page.waitForLoadState("networkidle");
    await dismissDialogs(page);

    // A document's row, found by the ⋯ button it ends in.
    const row = page
      .getByRole("listitem")
      .filter({ has: page.getByRole("button", { name: /^More for / }) })
      .filter({ visible: true });
    await expectMenusOnScreen(page, row.first());
    // The last row sits low enough that the menu flips above the press.
    await expectMenusOnScreen(page, row.last());
  });
});

test.describe("a right-click menu opens at the pointer on a wide screen", () => {
  test.skip(!SIGN_IN, "needs a signed-in chapter: MENU_FLOOR_SIGN_IN=1");
  test.setTimeout(120_000);

  test("its corner meets the pointer", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInAsDemoPresident(page);
    await page.goto("/chat");
    await page.waitForLoadState("networkidle");
    await dismissDialogs(page);

    const box = await page
      .getByRole("button", { name: /announcements/i })
      .first()
      .boundingBox();
    if (!box) throw new Error("no announcements row");
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.click(x, y, { button: "right" });
    const menu = page.locator('[role="menu"]');
    // Beside the pointer, not below it as at phone widths.
    await expect(menu).toHaveAttribute("data-side", "right");
    await settle(page);
    const corner = await menu.evaluate((element) =>
      element.getBoundingClientRect(),
    );
    // Radix sets the menu 2px beside the pointer.
    expect(Math.abs(corner.left - x)).toBeLessThanOrEqual(4);
    expect(Math.abs(corner.top - y)).toBeLessThanOrEqual(4);
  });
});

/**
 * Right-clicks the row at its left, centre and right, where a menu beside
 * the press fit, missed, and flipped, and checks each menu is on screen.
 */
async function expectMenusOnScreen(page: Page, row: Locator) {
  await expect(row).toBeVisible();
  for (const at of ["left", "centre", "right"] as const) {
    // Measured and pressed again if the list drew its rows anew in between
    // (a row that is gone measures 0 by 0, and a press there opens nothing).
    await expect(async () => {
      if ((await page.getByRole("menu").count()) === 0) {
        const box = await row.evaluate((element) => {
          const { x, y, width, height } = element.getBoundingClientRect();
          return { x, y, width, height };
        });
        expect(box.width).toBeGreaterThan(0);
        const x =
          at === "left"
            ? box.x + 12
            : at === "centre"
              ? box.x + box.width / 2
              : box.x + box.width - 12;
        await page.mouse.click(x, box.y + box.height / 2, { button: "right" });
      }
      await expect(page.getByRole("menu")).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    // Every press is at least 8px in, so the menu keeps the full gutter.
    await expectOneMenuOnScreen(page, PHONE_MENU_EDGE);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
  }
}

async function dismissDialogs(page: Page) {
  // Any dialog the first visit raises (Terms, What's new) sits over the
  // header.
  for (let i = 0; i < 3; i += 1) {
    if ((await page.getByRole("dialog").count()) === 0) break;
    await page.keyboard.press("Escape");
  }
}

/**
 * Waits for the open menu's zoom-in to finish and for Radix to have placed
 * it: until then it measures short, or sits parked above the screen.
 */
async function settle(page: Page) {
  const menu = page.locator('[role="menu"]').last();
  await menu.evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished)),
  );
  await expect
    .poll(() => menu.evaluate((element) => element.getBoundingClientRect().top))
    .toBeGreaterThanOrEqual(0);
}

/** One menu open, `edge` px or more inside the screen on every side. */
async function expectOneMenuOnScreen(page: Page, edge = 0) {
  await settle(page);
  const menus = await menuEdges(page);
  const height = page.viewportSize()?.height ?? 0;
  expect(menus.length).toBe(1);
  for (const menu of menus) {
    expect(menu.left).toBeGreaterThanOrEqual(edge);
    expect(menu.right).toBeLessThanOrEqual(FLOOR - edge);
    expect(menu.top).toBeGreaterThanOrEqual(0);
    expect(menu.bottom).toBeLessThanOrEqual(height);
  }
}
