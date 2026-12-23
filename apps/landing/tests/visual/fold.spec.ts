import { expect, test, type Page } from "@playwright/test";

/**
 * The site's geometry, asserted rather than eyeballed (#6138, #8871).
 *
 * These checks read numbers off a production build, so they never go stale
 * the way a pixel baseline does, and store nothing
 * (`.claude/skills/testing/SKILL.md`: no snapshot baselines in this repo).
 *
 *  1. No route opens a horizontal scrollbar at any width from a small phone to
 *     a desktop monitor. The rooms on Home and the scenes on the other pages
 *     hold pieces placed by hand, so one that escapes shows up here first.
 *  2. The fold carries the offer and the action: Home's headline and main
 *     button sit wholly inside the first screen at 1440x900 and 390x844.
 *  3. A page drawn as two compositions shows one of them on each side of 1024.
 *     Both render in the markup, so a broken media query would show both, or
 *     neither.
 *  4. Under reduced motion every room is already lit and everything in it
 *     shown, with nothing waiting on a scroll.
 *  5. The menu, the questions and the way to start a chapter work from the
 *     keyboard and carry what was typed to the web app.
 *  6. At the end of a page the nav steps aside, so it never sits over the
 *     sign, the form or the footer, and it returns on the way up. The menu
 *     closes when something beside it is pressed.
 *  7. Pricing and the logo work every time they are pressed, not only the
 *     first, and arrive at once.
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
  "/changelog",
  "/terms",
  "/privacy",
  "/ferpa",
  "/support",
  "/no-such-page",
];

const WIDTHS = [320, 390, 768, 899, 900, 1023, 1024, 1280, 1440, 1920];

async function overflowX(page: Page): Promise<number> {
  // `clientWidth`, not `innerWidth`: the latter counts a classic scrollbar,
  // which would hide an overflow up to the scrollbar's width.
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
}

async function open(page: Page, route: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto(route, { waitUntil: "load" });
}

test.describe("no horizontal scroll", () => {
  for (const route of ROUTES) {
    test(`${route} fits every width`, async ({ page }) => {
      for (const width of WIDTHS) {
        await open(page, route, width, 900);
        expect(
          await overflowX(page),
          `${route} at ${width}px scrolls sideways`,
        ).toBeLessThanOrEqual(0);
      }
    });
  }
});

test.describe("the fold", () => {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    test(`Home's headline and main button are inside the first screen at ${width}`, async ({
      page,
    }) => {
      await open(page, "/", width, height);
      for (const locator of [
        page.getByRole("heading", { level: 1 }),
        page
          .locator("main")
          .getByRole("link", { name: "Set up your chapter" })
          .first(),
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
    await open(page, "/chat", width, 900);
    await expect(page.locator("main .only-wide").first()).toBeVisible({
      visible: wide,
    });
    await expect(page.locator("main .only-narrow").first()).toBeVisible({
      visible: !wide,
    });
  }
});

test("reduced motion lights every room without a scroll", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/", 1440, 900);
  const rooms = page.locator("main [data-room]");
  await expect(rooms).toHaveCount(6);
  await expect(page.locator("main [data-room]:not([data-lit])")).toHaveCount(0);
  // Read once each room is lit: nothing is still on its way in.
  const moving = await page.evaluate(
    () =>
      document.getAnimations().filter((a) => a.playState === "running").length,
  );
  expect(moving).toBe(0);
});

for (const [route, width, height] of [
  ["/", 1440, 700],
  ["/", 390, 664],
  ["/about", 1440, 700],
  // A page that ends on the footer alone.
  ["/support", 390, 664],
] as const) {
  test(`the nav steps aside at the end of ${route} at ${width}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, route, width, height);
    const nav = page.getByRole("navigation", { name: "Site" });
    await expect(nav).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(nav).toBeHidden();
    await page.evaluate(() => window.scrollTo(0, 300));
    await expect(nav).toBeVisible();
  });
}

test("the sign is clear of the nav while its name is typed", async ({
  page,
}) => {
  // About what an iPhone shows above its keyboard.
  await open(page, "/", 390, 411);
  const sign = page.locator("[data-nav-end]").first();
  await expect(sign).toContainText("Your chapter");
  await sign.evaluate((el) =>
    window.scrollBy(0, el.getBoundingClientRect().top - 40),
  );
  await expect(page.getByRole("navigation", { name: "Site" })).toBeHidden();
});

test("a press beside the open menu closes it", async ({ page }) => {
  await open(page, "/", 390, 844);
  const menu = page
    .getByRole("navigation", { name: "Site" })
    .locator("details")
    .filter({ hasText: "Menu" });
  await menu.locator("summary").click();
  await expect(menu).toHaveAttribute("open", "");
  // The press alone, because iPhone Safari may never send the click.
  await page.locator("h1").dispatchEvent("pointerdown");
  await expect(menu).not.toHaveAttribute("open", "");
});

test("Pricing and the logo work every time, and arrive at once", async ({
  page,
}) => {
  await open(page, "/", 1440, 900);
  const nav = page.getByRole("navigation", { name: "Site" });
  const scrolled = () => page.evaluate(() => Math.round(window.scrollY));
  const pricing = nav.getByRole("link", { name: "Pricing" });
  await pricing.click();
  await expect.poll(scrolled).toBeGreaterThan(3000);
  const there = await scrolled();
  await page.evaluate(() => window.scrollTo(0, 600));
  await pricing.click();
  // One frame: a scroll through every room on the way there is hard to look at.
  await page.evaluate(() => new Promise(requestAnimationFrame));
  expect(await scrolled()).toBe(there);

  const logo = nav.getByRole("link", { name: "Frapp", exact: true });
  await logo.click();
  await expect.poll(scrolled).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 900));
  await logo.click();
  await expect.poll(scrolled).toBe(0);
});

test.describe("from the keyboard", () => {
  for (const [width, menu] of [
    [1440, "Features"],
    [390, "Menu"],
  ] as const) {
    test(`${menu} opens with Enter and closes with Escape at ${width}`, async ({
      page,
    }) => {
      await open(page, "/", width, 900);
      const nav = page.getByRole("navigation", { name: "Site" });
      const summary = nav.locator("summary").filter({ hasText: menu });
      const meetings = nav
        .locator("details[open]")
        .getByRole("link", { name: "Meetings" });
      await summary.focus();
      await page.keyboard.press("Enter");
      await expect(meetings).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(meetings).toBeHidden();
      await expect(summary).toBeFocused();
    });
  }

  test("a question changes the answer", async ({ page }) => {
    await open(page, "/", 1440, 900);
    const question = page.getByRole("button", {
      name: "who's booking the buses",
    });
    await question.focus();
    await page.keyboard.press("Enter");
    await expect(question).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByText("they need to be booked by February 12"),
    ).toBeVisible();
  });

  test("a typed name goes to the web app, and starting without one works too", async ({
    page,
  }) => {
    for (const typed of ["Example chapter", ""]) {
      let asked: URL | null = null;
      await page.route("**/found**", async (route) => {
        asked = new URL(route.request().url());
        await route.fulfill({
          status: 200,
          contentType: "text/html",
          body: "<h1>Start</h1>",
        });
      });
      await open(page, "/", 390, 844);
      const name = page.getByRole("textbox", { name: "Your chapter's name" });
      await name.fill(typed);
      await name.press("Enter");
      await expect(page.getByRole("heading", { name: "Start" })).toBeVisible();
      expect(asked!.pathname).toBe("/found");
      expect(asked!.searchParams.get("chapter")).toBe(typed);
    }
  });
});
