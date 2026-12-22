import type { BrowserContext, Page } from "@playwright/test";

/*
 * The local demo seed's login and chapter, for the signed-in floors
 * (`signed-in.ts`) and the signed-in local modes of `menu-floor.spec.ts`,
 * `settings-switch.spec.ts` and `picker-scroll.spec.ts`: `LOCAL_DEMO_*` and
 * `demoIds(TEMPLATE_NAMESPACE)` in `scripts/demo/seed-demo.mjs`, which notes
 * this copy. Restated rather than imported: `check-types` compiles this file,
 * and the seed script is untyped JavaScript outside the web app.
 */
const DEMO_EMAIL = "marcus.ellison@example.com";
const DEMO_PASSWORD = "DemoShowcase!2026";
const DEMO_CHAPTER_ID = "c0ffee00-0000-4000-8000-000000000001";
/** Marcus's `users.id` in the demo seed. */
const DEMO_USER_ID = "c0ffee00-0000-4000-8000-100000000001";

/** A navigation another one replaced, as a redirect does mid-load. */
const SENT_ON = /ERR_ABORTED|interrupted by another navigation/;

/**
 * Signs in as the demo president, makes the demo chapter active and agrees
 * to the Terms, leaving the page on Directory. The
 * timeout allows a dev server's first compile of the redirect's route.
 */
export async function signInAsDemoPresident(page: Page) {
  await rememberDemoAccount(page.context());
  await page.goto("/sign-in", { waitUntil: "networkidle" });
  // The demo accounts have passwords: sign-in keeps that way in under the
  // address, behind "Have a password?" (`SignInWays`, #6460, #8311).
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByRole("button", { name: "Have a password?" }).click();
  await page.fill('input[type="email"]', DEMO_EMAIL);
  await page.fill('input[type="password"]', DEMO_PASSWORD);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith("/sign-in"), {
      timeout: 60_000,
    }),
    page.click('button[type="submit"]'),
  ]);
  // The active chapter lives in a persisted store only the chapter picker
  // writes, so a fresh sign-in leaves every chapter query disabled
  // (`scripts/demo/capture-screenshots.mjs` says more).
  await page.evaluate(
    ({ chapterId }) => {
      localStorage.setItem(
        "frapp-active-chapter",
        JSON.stringify({
          state: { activeChapterId: chapterId, hasHydrated: true },
          version: 0,
        }),
      );
    },
    { chapterId: DEMO_CHAPTER_ID },
  );
  // Seeded logins have accepted no Terms (#2302). The prompt is the
  // dashboard's, so it mounts on a dashboard route, not on the sign-in redirect.
  // An account previewing the new Frapp is sent on from here as the page
  // loads, which aborts this navigation; the page it lands on is fine. Any
  // other failure is real.
  await page.goto("/members", { waitUntil: "networkidle" }).catch((error) => {
    if (!SENT_ON.test(String(error))) throw error;
    return page.waitForLoadState("networkidle");
  });
  const terms = page.locator("#terms-prompt-accept");
  if (await terms.isVisible().catch(() => false)) {
    await terms.check();
    await page
      .locator('form:has(#terms-prompt-accept) button[type="submit"]')
      .click();
    await terms.waitFor({ state: "detached" });
  }
}

/**
 * Clears what the new app raises over a page on its own: its Terms prompt
 * (agreed to, as above) and What's new.
 */
export async function dismissNewAppDialogs(page: Page) {
  await passWelcomeBack(page);
  const agree = page.getByRole("button", { name: "Agree and continue" });
  if (await agree.isVisible().catch(() => false)) {
    await page.getByRole("checkbox").first().check();
    await agree.click();
    await agree.waitFor({ state: "detached" });
  }
  const gotIt = page.getByRole("button", { name: "Got it" });
  if (await gotIt.isVisible().catch(() => false)) await gotIt.click();
  for (let tries = 0; tries < 3; tries += 1) {
    if (!(await page.getByRole("dialog").count())) return;
    await page.keyboard.press("Escape");
  }
}

/**
 * Welcome back (Cutover 4.6, #6564) shows once when an account that has a
 * chapter signs in on a browser that has never held it, which is every fresh
 * test browser. A member presses Continue; so does the test.
 */
export async function passWelcomeBack(page: Page) {
  const heading = page.getByRole("heading", { name: /^Welcome back/ });
  if (!(await heading.isVisible().catch(() => false))) return;
  await page.getByRole("button", { name: "Continue" }).click();
  await heading.waitFor({ state: "detached" });
}

/**
 * Marks every page of `context` as a browser that has held the demo account,
 * before any of the app's code runs, so the new look's Welcome back (#6564),
 * which a browser new to an account shows once, stays out of the way of what
 * a test looks at. A test that wants a browser new to the account leaves this
 * out and meets Welcome back (`passWelcomeBack`).
 */
export async function rememberDemoAccount(context: BrowserContext) {
  await context.addInitScript((userId) => {
    try {
      window.localStorage.setItem(
        "frapp.web.accounts-held",
        JSON.stringify([userId]),
      );
    } catch {
      // A page without storage meets Welcome back instead.
    }
  }, DEMO_USER_ID);
}
