import { expect, test, type Page } from "@playwright/test";

/**
 * The site's geometry, asserted rather than eyeballed (#6138).
 *
 * The site is drawn twice: the 1440 composition (`Home` and the other wide
 * canvas boards), zoomed down in steps to 1024, and the phone composition
 * (`HomePhone`) below 1024. These checks read numbers off a production build,
 * so they never go stale the way a pixel baseline does, and store nothing
 * (`.claude/skills/testing/SKILL.md`: no snapshot baselines in this repo).
 *
 *  1. No route opens a horizontal scrollbar at any width the site is drawn
 *     for, from a small phone to the full board. Every scene is positioned
 *     in board pixels, so one that escapes its panel shows up here first.
 *  2. The fold carries the offer and the action: Home's H1 and its email
 *     field sit wholly inside the first screen at 1440x900 and 390x844.
 *  3. Below 1024 the wide composition is gone and the phone one is shown,
 *     and the reverse above it. Both render in the markup, so a broken media
 *     query would show both, or neither.
 *  4. "Join the waitlist" stays grey (aria-disabled) until something is typed
 *     (Paul's rule: a main action is greyed out until its requirement is met).
 *  5. Under reduced motion every scene is already shown, with nothing
 *     waiting on a scroll to appear.
 */

const ROUTES = [
  "/",
  "/chat",
  "/events",
  "/tasks",
  "/minutes",
  "/documents",
  "/ask",
  "/chapters",
  "/apps",
  "/about",
  "/compare/groupme",
  "/compare/discord",
  "/joined",
  "/changelog",
  "/privacy",
];

const WIDTHS = [320, 390, 768, 1023, 1024, 1280, 1440];

async function overflowX(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

test.describe("no horizontal scroll", () => {
  for (const route of ROUTES) {
    test(`${route} fits every width`, async ({ page }) => {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(route, { waitUntil: "load" });
        expect(await overflowX(page), `${route} at ${width}px scrolls sideways`).toBeLessThanOrEqual(0);
      }
    });
  }
});

test.describe("the fold", () => {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    test(`Home's headline and email field are inside the first screen at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/", { waitUntil: "load" });
      for (const locator of [
        page.locator("h1:visible").first(),
        page.locator('input[name="email"]:visible').first(),
      ]) {
        const box = await locator.boundingBox();
        expect(box, "not rendered").not.toBeNull();
        expect(box!.y).toBeGreaterThanOrEqual(0);
        expect(box!.y + box!.height).toBeLessThanOrEqual(height);
      }
    });
  }
});

test("one composition at a time on each side of 1024", async ({ page }) => {
  for (const [width, wide] of [
    [1023, false],
    [1024, true],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/", { waitUntil: "load" });
    // Inside `main`: the phone nav bar is `.only-narrow` too, and has no
    // height of its own, so it never counts as visible.
    await expect(page.locator("main .only-wide").first()).toBeVisible({ visible: wide });
    await expect(page.locator("main .only-narrow").first()).toBeVisible({ visible: !wide });
  }
});

test("Join the waitlist is grey until an email is typed", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "load" });
  const form = page.locator("form.wl:visible").first();
  const button = form.getByRole("button", { name: "Join the waitlist" });
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await form.locator('input[name="email"]').fill("a@b.co");
  await expect(button).not.toHaveAttribute("aria-disabled", "true");
});

test("reduced motion shows every scene without a scroll", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "load" });
  const hidden = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".only-wide .vz")]
      .filter((el) => getComputedStyle(el).opacity !== "1")
      .map((el) => el.closest("section")?.getAttribute("aria-labelledby") ?? "?"),
  );
  expect(hidden).toEqual([]);
});
