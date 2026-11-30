import { expect, test, type Page } from "@playwright/test";

/**
 * The shared Filter menu stays inside a 375px screen (#6350).
 *
 * At phone widths a filter's options open inside the menu, in place of its
 * rows (`IN_PLACE_OPTIONS_QUERY` in `components/shared/filter-menu.tsx`). A
 * submenu beside the menu used to open half past the screen's edge, because
 * Radix flips a submenu left or right but never below, and at 375px neither
 * side had room. `responsive-floor.spec.ts` can't see that: the menu is a
 * portal, so the page itself never scrolls sideways.
 *
 * Measured on Directory, the first list page to use the menu; every other
 * list draws the same component.
 *
 * **Signed in only.** Without a session Directory draws no Filter button, so
 * CI's sessionless harness skips this; `filter-menu.spec.tsx` pins the
 * behaviour there. Run it against the demo seed the way
 * `beside-chat-floor.spec.ts`'s header says, from `apps/web`:
 *
 *   PLAYWRIGHT_BASE_URL=http://localhost:3000 FILTER_MENU_SIGN_IN=1 \
 *     npx playwright test filter-menu-floor
 *
 * It fails on the submenu this replaced: two menus, the second off the edge.
 *
 * Deliberately NOT a screenshot: it compares integers.
 */

const FLOOR = 375;
const SIGN_IN = process.env.FILTER_MENU_SIGN_IN === "1";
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

test.describe("the Filter menu holds a 375px screen", () => {
  test.skip(!SIGN_IN, "needs a signed-in chapter: FILTER_MENU_SIGN_IN=1");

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
    // Any dialog the first visit raises (Terms, What's new) sits over the
    // header.
    for (let i = 0; i < 3; i += 1) {
      if ((await page.getByRole("dialog").count()) === 0) break;
      await page.keyboard.press("Escape");
    }

    await page.locator("[data-filter-menu-trigger]:visible").first().click();
    await page.getByRole("menuitem").first().click();
    await expect(page.getByRole("menuitemradio").first()).toBeVisible();

    const menus = await menuEdges(page);
    expect(menus.length).toBe(1);
    for (const menu of menus) {
      expect(menu.left).toBeGreaterThanOrEqual(0);
      expect(menu.right).toBeLessThanOrEqual(FLOOR);
    }
  });
});
