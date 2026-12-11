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
 *  6. At the end of a page the floating nav steps aside, so it never sits
 *     over the closing form or the footer, and it returns on the way up.
 *  7. `/joined`, which draws its steps only in the browser: the details form
 *     sends only what was typed, and a sign-up the API no longer knows offers
 *     a fresh join outside the details form.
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
  "/terms",
  "/privacy",
  "/ferpa",
  "/support",
  "/no-such-page",
];

const WIDTHS = [320, 390, 768, 1023, 1024, 1280, 1440];

async function overflowX(page: Page): Promise<number> {
  // `clientWidth`, not `innerWidth`: the latter counts a classic scrollbar,
  // which would hide an overflow up to the scrollbar's width.
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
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

for (const size of [
  { width: 1440, height: 900, nav: ".navrow" },
  { width: 390, height: 844, nav: ".bar.only-narrow" },
]) {
  test(`the nav steps aside at the page end at ${size.width}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto("/about", { waitUntil: "load" });
    const nav = page.locator(size.nav).first();
    await page.evaluate(() => window.scrollTo(0, 1200));
    await expect(nav).not.toHaveClass(/\baway\b/);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(nav).toHaveClass(/\baway\b/);
    await page.evaluate(() => window.scrollTo(0, 1200));
    await expect(nav).not.toHaveClass(/\baway\b/);
  });
}

test.describe("/joined", () => {
  // The token the waitlist form keeps (`lib/waitlist.ts`).
  const seed = (page: Page) =>
    page.addInitScript(() => window.localStorage.setItem("frapp.waitlist.token", "t-test"));

  test("saves only the fields that were typed", async ({ page }) => {
    await seed(page);
    let body: unknown = null;
    await page.route("**/v1/waitlist/details", async (route) => {
      body = route.request().postDataJSON();
      await route.fulfill({ status: 204 });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/joined", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "You are on the list." })).toBeVisible();
    const save = page.getByRole("button", { name: "Save" });
    await expect(save).toHaveAttribute("aria-disabled", "true");
    await page.locator('input[name="school"]').fill("Example State");
    await save.click();
    await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();
    expect(body).toEqual({ token: "t-test", school: "Example State" });
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
    const copy = await page.locator("main").innerText();
    expect(copy).not.toContain("\u2014");
  });

  test("offers a fresh join, outside the details form, when the sign-up is gone", async ({ page }) => {
    await seed(page);
    await page.route("**/v1/waitlist/details", (route) =>
      route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({ code: "waitlist.details.invalid" }),
      }),
    );
    await page.goto("/joined", { waitUntil: "load" });
    await page.locator('input[name="organization"]').fill("Example chapter");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("main").getByRole("alert")).toContainText("Join again");
    const email = page.locator('main input[name="email"]');
    await expect(email).toBeVisible();
    expect(await page.locator("form form").count()).toBe(0);
  });
});
