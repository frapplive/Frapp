import { expect, test } from "@playwright/test";

import { SIGNED_IN, openScreen, useDemoSession } from "./signed-in";

/**
 * The sidebar keeps room for at least eight channel rows at 1024×768
 * (#5946), asserted rather than eyeballed.
 *
 * Paul asked for channels "always visible": the sidebar holds its fixed rows
 * (the chapter, New, the pages, More), then the chapter's channels in
 * whatever height is left, then the member at the foot. Every fixed row
 * added is a row taken from the list, and this test is what stops the
 * fixed rows growing back into it one "just one more row" at a time.
 *
 * **Since the flip (#6460)** it measures the new Frapp's sidebar, signed in
 * as the demo president on `web-app-walk`'s stack (`signed-in.ts`; it skips
 * in `web-responsive-floor`, whose sessionless pages draw nothing). It
 * measures the room the list is given, from under More to the member at the
 * foot, against eight of the rows actually drawn (their step read from two
 * neighbouring channels) and one category heading, so a taller row or a
 * new fixed row both count against it.
 *
 * Deliberately NOT a screenshot: it compares two integers, so it cannot
 * drift with a Chromium revision.
 */

const WIDTH = 1024;
const HEIGHT = 768;
const MIN_ROWS = 8;

test.describe("the sidebar's channel list", () => {
  test.skip(!SIGNED_IN, "needs a signed-in chapter: APP_WALK=1 or FLOOR_SIGN_IN=1");
  useDemoSession(test);

  test("keeps eight channel rows in view at 1024×768", async ({ page }) => {
    await page.setViewportSize({ width: WIDTH, height: HEIGHT });
    await openScreen(page, "/events");
    const nav = page.getByRole("navigation").first();
    await expect(nav).toBeVisible();

    // Two of the demo chapter's channels, next to each other in its first
    // category, give the row's step; More is the last fixed row; the member
    // is the last control at the foot.
    const exec = nav.getByRole("button", { name: /^exec\b/ });
    const general = nav.getByRole("button", { name: /^general\b/ });
    const more = nav.getByRole("button", { name: /^More\b/ });
    await expect(exec).toBeVisible();
    await expect(general).toBeVisible();
    await expect(more).toBeVisible();
    const foot = nav.locator("button, a").last();

    const [execBox, generalBox, moreBox, footBox] = await Promise.all(
      [exec, general, more, foot].map((row) => row.boundingBox()),
    );
    const step = Math.abs((generalBox?.y ?? 0) - (execBox?.y ?? 0));
    const room = (footBox?.y ?? 0) - ((moreBox?.y ?? 0) + (moreBox?.height ?? 0));
    // Eight rows and one category heading, which is about a row tall.
    const need = (MIN_ROWS + 1) * step;

    expect(step, "two neighbouring channel rows should be one step apart").toBeGreaterThan(0);
    expect(
      room,
      `The channel list gets ${Math.round(room)}px at ${WIDTH}×${HEIGHT}, under ` +
        `the ${Math.round(need)}px eight rows of ${Math.round(step)}px and a ` +
        "heading need. Find the new row a home inside an existing one (a page, " +
        "or the member's menu).",
    ).toBeGreaterThanOrEqual(need);
  });
});
