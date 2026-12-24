import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

import { DASHBOARD_ROUTES, PRE_AUTH_ROUTES } from "./routes";

/**
 * The 375px floor for the routes a signed-out visitor sees.
 *
 * `responsive-floor.spec.ts` can't cover them: it asserts each route did
 * **not** land on `/sign-in`, the guard that stops a regressed
 * `SUPABASE_AUTH_BYPASS` from measuring the sign-in screen under every other
 * route's name. Here that is backwards, so each route says where it lands.
 */

const FLOOR = 375;

test.describe("pre-auth routes hold the 375px floor", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: FLOOR, height: 800 });
  });

  for (const { route, expectUrl } of PRE_AUTH_ROUTES) {
    test(`${route} does not scroll horizontally at ${FLOOR}px`, async ({
      page,
    }) => {
      await page.goto(route);
      await page.waitForLoadState("networkidle");

      await expect(page).toHaveURL(expectUrl);
      await expect(
        page.getByRole("button", { name: "Continue with email" }),
      ).toBeVisible();

      // The words scroll in a box of their own (`frapp/start/stage.tsx`), so
      // the document alone would always hold the floor.
      const measured = await page.evaluate(() => {
        const inside = [...document.querySelectorAll("main *")];
        const scrollers = [
          document.documentElement,
          ...inside.filter((el) =>
            /auto|scroll/.test(getComputedStyle(el).overflowX),
          ),
        ];
        const widest = inside.sort(
          (a, b) =>
            b.getBoundingClientRect().right - a.getBoundingClientRect().right,
        )[0];
        return {
          scrollers: scrollers.length,
          past: Math.max(
            ...scrollers.map((el) => el.scrollWidth - el.clientWidth),
          ),
          widest: widest
            ? `<${widest.tagName.toLowerCase()} class="${widest.getAttribute("class") ?? ""}">`
            : "nothing",
        };
      });

      expect(measured.scrollers, "nothing in <main> scrolls").toBeGreaterThan(
        1,
      );
      expect(
        measured.past,
        `${route} overflows by ${measured.past}px. Furthest right in <main>: ${measured.widest}`,
      ).toBeLessThanOrEqual(0);
    });
  }
});

/**
 * The guard this suite's existence costs, restored.
 *
 * Playwright exits 1 only when a run collects **no** tests
 * (docs/ci-cd/quality-gates.md). So with more than one spec in this
 * directory, deleting or renaming the floor spec would let the run pass on the
 * survivors and exit 0 with the floor silently unmeasured.
 *
 * Taken on, and closed for those cases. Deleting or renaming
 * `responsive-floor.spec.ts`, dropping its read of `DASHBOARD_ROUTES`, or
 * shrinking `routes.ts` turns this spec red, which is a strictly better guard
 * than the one it replaces, because the old one only fired when the directory
 * collected nothing at all. It does not read what the floor spec does with the
 * list: a `.slice()`, a `.skip` or a removed assertion there still passes.
 */
test("the dashboard floor suite still exists and still measures every dashboard route", () => {
  // `new URL(..., import.meta.url)` rather than `__dirname`: Playwright loads
  // these specs as ES modules, where `__dirname` is not defined at all.
  const sibling = new URL("./responsive-floor.spec.ts", import.meta.url);
  const source = readFileSync(sibling, "utf8");
  expect(
    source,
    "responsive-floor.spec.ts must keep reading DASHBOARD_ROUTES from routes.ts",
  ).toMatch(/DASHBOARD_ROUTES/);
  expect(
    DASHBOARD_ROUTES,
    "a dashboard route was removed from the required floor gate",
    // Sixteen since #3827: `/billing` became a redirect into `/settings`
    // (Plan and billing), which this list already measures. Fifteen since
    // study zones moved into Settings: `/geofences` redirects there too.
    // Thirteen since #3837: `/reports` and `/discord-import` redirect into
    // Chapter settings as well.
    // Fourteen since #5924: `/rush`, the recruitment pipeline.
    // Fifteen since #5946: `/messages`, the Messages page.
    // Twelve since #5950: `/points`, `/service` and `/study` redirect to the
    // member's own panels on `/profile`, which this list already measures.
    // Eleven since #5948: `/tasks` redirects to `/activity`, measured above.
    // Eight since the flip (#6460): `/activity`, `/preferences` and
    // `/backwork` redirect into `/events`, `/settings` and `/documents`.
  ).toHaveLength(8);
});
