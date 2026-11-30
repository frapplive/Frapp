import { expect, test, type Page } from "@playwright/test";

/**
 * A submenu stays inside a 375px screen (#6350, #6363).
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
 * there. Run it against the demo seed the way `beside-chat-floor.spec.ts`'s
 * header says, from `apps/web`:
 *
 *   PLAYWRIGHT_BASE_URL=http://localhost:3000 MENU_FLOOR_SIGN_IN=1 \
 *     npx playwright test menu-floor
 *
 * It fails on the submenu this replaced: two menus, the second off the edge.
 *
 * Deliberately NOT a screenshot: it compares integers.
 */

const FLOOR = 375;
const SIGN_IN = process.env.MENU_FLOOR_SIGN_IN === "1";
// The local demo seed's login and chapter, restated as
// `beside-chat-floor.spec.ts` does and for the same reason.
const DEMO_EMAIL = "marcus.ellison@example.com";
const DEMO_PASSWORD = "DemoShowcase!2026";
const DEMO_CHAPTER_ID = "c0ffee00-0000-4000-8000-000000000001";

async function signInAsDemoPresident(page: Page) {
  await page.goto("/sign-in", { waitUntil: "networkidle" });
  await page.fill("#email", DEMO_EMAIL);
  await page.fill("#password", DEMO_PASSWORD);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith("/sign-in"), {
      timeout: 60_000,
    }),
    page.click('button[type="submit"]'),
  ]);
  await page.evaluate((chapterId) => {
    localStorage.setItem(
      "frapp-active-chapter",
      JSON.stringify({
        state: { activeChapterId: chapterId, hasHydrated: true },
        version: 0,
      }),
    );
  }, DEMO_CHAPTER_ID);
}

/** Each open menu's left and right edges, in CSS pixels. */
function menuEdges(page: Page) {
  return page.locator('[role="menu"]').evaluateAll((menus) =>
    menus.map((menu) => {
      const box = menu.getBoundingClientRect();
      return { left: box.left, right: box.right };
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

async function dismissDialogs(page: Page) {
  // A login that hasn't agreed to the current Terms is held at the gate,
  // which Escape doesn't close.
  const agree = page.getByRole("button", { name: "Agree and continue" });
  if (await agree.isVisible()) {
    await page.getByRole("dialog").getByRole("checkbox").first().check();
    await agree.click();
    await expect(agree).toBeHidden();
  }
  // Any dialog the first visit raises (Terms, What's new) sits over the
  // header.
  for (let i = 0; i < 3; i += 1) {
    if ((await page.getByRole("dialog").count()) === 0) break;
    await page.keyboard.press("Escape");
  }
}

async function expectOneMenuOnScreen(page: Page) {
  const menus = await menuEdges(page);
  expect(menus.length).toBe(1);
  for (const menu of menus) {
    expect(menu.left).toBeGreaterThanOrEqual(0);
    expect(menu.right).toBeLessThanOrEqual(FLOOR);
  }
}
