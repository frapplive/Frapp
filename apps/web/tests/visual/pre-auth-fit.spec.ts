import { expect, test } from "@playwright/test";

/**
 * Sign-in fits a small laptop window without scrolling.
 *
 * Paul, 2026-11-05: sign-in scrolled even on his laptop, and an average screen
 * is smaller. 1280×650 is a 1366×768 or 1280×720 laptop once the browser's own
 * chrome takes its share.
 */

const FIT = { width: 1280, height: 650 } as const;

test(`/sign-in does not scroll vertically at ${FIT.width}×${FIT.height}`, async ({
  page,
}) => {
  await page.setViewportSize(FIT);
  await page.goto("/sign-in");
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(
    page.getByRole("button", { name: "Continue with email" }),
  ).toBeVisible();

  // The words scroll in a box of their own (`frapp/start/stage.tsx`), so the
  // document alone would always fit.
  const past = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll("main *")]
      .filter(
        (el) =>
          el === document.documentElement ||
          /auto|scroll/.test(getComputedStyle(el).overflowY),
      )
      .map((el) => el.scrollHeight - el.clientHeight),
  );
  expect(past.length, "nothing in <main> scrolls").toBeGreaterThan(1);
  expect(
    Math.max(...past),
    "how far /sign-in scrolls, in pixels",
  ).toBeLessThanOrEqual(0);
});
