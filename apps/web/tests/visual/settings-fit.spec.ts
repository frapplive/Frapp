import { expect, test, type Page } from "@playwright/test";

import { SIGNED_IN, openScreen, useDemoSession } from "./signed-in";

/**
 * A Settings page uses the whole panel it is given (#9424): its groups stand
 * in two columns that reach the panel's far edge where there is room, and in
 * one where there isn't, and Tab goes down the page as it is drawn.
 *
 * jsdom lays nothing out, so the unit tests can't see any of this. Signed in
 * as the demo president on `web-app-walk`'s stack (`signed-in.ts`); it skips
 * in `test:floor`.
 *
 * Deliberately NOT a screenshot: it compares edges.
 */

const WIDE = { width: 1920, height: 1080 };
const NARROW = { width: 1100, height: 900 };

/**
 * Pages of each shape, with the words of a card at the panel's near edge and
 * of one at its far edge.
 */
const PAGES: [route: string, near: string, far: string][] = [
  ["/settings/notifications", "Quiet hours", "Events"],
  ["/settings/linked-apps", "Calendar apps", "Claude"],
  ["/settings/account", "Email", "Delete account"],
  ["/settings/chapter/roles", "President", "Everyone"],
  [
    "/settings/chapter/points",
    "Adjustments per officer each hour",
    "Points goal",
  ],
  // Only its Permissions, which has nothing to stand beside.
  ["/settings/chapter/calendar?tab=tasks", "Manage tasks", "Manage tasks"],
  // Pictures.
  ["/settings/appearance", "Comfortable", "Compact"],
];

/** The panel a page is drawn in: the shell's list behind it scrolls too. */
const PANEL = '[role="dialog"] [data-scroll-gutter]';

/**
 * How far the cards holding `near` and `far` stop short of the panel's edges,
 * in whole pixels. By card, because a switch over the columns or the page's
 * own section reaches the edge whatever its groups do.
 */
async function short(page: Page, near: string, far: string) {
  const panel = page.locator(PANEL);
  const card = (words: string) =>
    panel
      .locator('[role="list"], [role="radio"]')
      .filter({ has: page.getByText(words, { exact: true }) })
      .first();
  const edges = await panel.evaluate((at) => {
    const { paddingLeft, paddingRight } = getComputedStyle(at);
    const { left } = at.getBoundingClientRect();
    return {
      left: left + Number.parseFloat(paddingLeft),
      right: left + at.clientWidth - Number.parseFloat(paddingRight),
      sideways: at.scrollWidth - at.clientWidth,
    };
  });
  await expect(card(near)).toBeVisible();
  const [first, last] = [
    (await card(near).boundingBox())!,
    (await card(far).boundingBox())!,
  ];
  return {
    near: Math.round(first.x - edges.left),
    far: Math.round(edges.right - (last.x + last.width)),
    sideways: edges.sideways,
  };
}

/** Where a group's heading, or a row's words, are drawn. */
async function placeOf(page: Page, words: string) {
  const at = page.locator(PANEL).getByText(words, { exact: true }).first();
  await expect(at).toBeVisible();
  return (await at.boundingBox())!;
}

test.describe("a Settings page fills its panel", () => {
  test.skip(
    !SIGNED_IN,
    "needs a signed-in chapter: APP_WALK=1 or FLOOR_SIGN_IN=1",
  );
  useDemoSession(test);

  test("reaches both edges of the panel, wide and narrow", async ({ page }) => {
    test.setTimeout(90_000);
    for (const size of [WIDE, NARROW]) {
      await page.setViewportSize(size);
      for (const [route, near, far] of PAGES) {
        await openScreen(page, route);
        expect(
          await short(page, near, far),
          `${route} at ${size.width}`,
        ).toEqual({ near: 0, far: 0, sideways: 0 });
      }
    }
  });

  test("stands its groups side by side, and one under another", async ({
    page,
  }) => {
    await page.setViewportSize(WIDE);
    await openScreen(page, "/settings/chapter/points");
    const wide = {
      rules: await placeOf(page, "Rules"),
      goal: await placeOf(page, "Goal"),
      tools: await placeOf(page, "Tools"),
      permissions: await placeOf(page, "Permissions"),
    };
    expect(wide.goal.x).toBeGreaterThan(wide.rules.x);
    expect(wide.goal.y).toBe(wide.rules.y);
    expect(wide.tools.x).toBe(wide.rules.x);
    expect(wide.permissions.x).toBe(wide.goal.x);

    await page.setViewportSize(NARROW);
    const narrow = {
      goal: await placeOf(page, "Goal"),
      permissions: await placeOf(page, "Permissions"),
    };
    expect(narrow.goal.x).toBe((await placeOf(page, "Rules")).x);
    expect(narrow.permissions.y).toBeGreaterThan(narrow.goal.y);
    expect(narrow.permissions.y).toBeGreaterThan(
      (await placeOf(page, "Tools")).y,
    );
  });

  test("Tab goes down one column in the order it is drawn", async ({
    page,
  }) => {
    await page.setViewportSize(NARROW);
    for (const route of [
      "/settings/notifications",
      "/settings/chapter/points",
    ]) {
      await openScreen(page, route);
      await page.getByRole("button", { name: "Close settings" }).focus();
      const seen: number[] = [];
      for (;;) {
        await page.keyboard.press("Tab");
        const y = await page.evaluate((selector) => {
          const at = document.activeElement;
          const panel = document.querySelector(selector)!;
          if (!at || !panel.contains(at)) return null;
          return at.getBoundingClientRect().top + panel.scrollTop;
        }, PANEL);
        if (y === null || seen.length > 40) break;
        seen.push(Math.round(y));
      }
      expect(seen.length, `${route}: its controls`).toBeGreaterThan(4);
      expect(seen, `${route}: down the page`).toEqual(
        [...seen].sort((a, b) => a - b),
      );
    }
  });

  test("Claude's page is one scene, what they say between the two", async ({
    page,
  }) => {
    // The stack has no Claude to link, so its read is answered here.
    await page.route("**/v1/ai-connections", (route) =>
      route.fulfill({
        json: { address: "https://example.com/mcp", apps: [] },
        headers: {
          "access-control-allow-origin": new URL(page.url()).origin,
          "access-control-allow-credentials": "true",
        },
      }),
    );
    await page.setViewportSize(WIDE);
    await openScreen(page, "/settings/linked-apps?view=claude");
    const parts = await page
      .locator(`${PANEL} svg.fr\\:size-lights-tile`)
      .evaluateAll((tiles) => {
        const talk = tiles[0]!.parentElement!.nextElementSibling!;
        const [claude, frapp] = tiles.map((tile) =>
          tile.getBoundingClientRect(),
        );
        const said = talk.getBoundingClientRect();
        return {
          tiles: tiles.length,
          between: claude!.right < said.left && said.right < frapp!.left,
        };
      });
    expect(parts).toEqual({ tiles: 2, between: true });
  });
});
