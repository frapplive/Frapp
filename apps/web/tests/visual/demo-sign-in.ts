import { expect, type BrowserContext, type Page } from "@playwright/test";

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
  // address, behind "Have a password?" (`start/sign-in-steps.tsx`).
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByRole("button", { name: "Have a password?" }).click();
  // By role: the last step's own field stays a moment, hidden from this.
  const password = page.locator('input[type="password"]');
  await password.waitFor();
  await page.getByRole("textbox", { name: "Email" }).fill(DEMO_EMAIL);
  await password.fill(DEMO_PASSWORD);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith("/sign-in"), {
      timeout: 60_000,
    }),
    page.getByRole("button", { name: "Sign in", exact: true }).click(),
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
  // Seeded logins have accepted no Terms (#2302), and the page that asks stands
  // in front of the app's own routes, not the sign-in redirect. An account previewing the new Frapp is sent on from here as the page
  // loads, which aborts this navigation; the page it lands on is fine. Any
  // other failure is real.
  await page.goto("/members", { waitUntil: "networkidle" }).catch((error) => {
    if (!SENT_ON.test(String(error))) throw error;
    return page.waitForLoadState("networkidle");
  });
  // One or the other: a Terms page this no longer knows by its button fails
  // here, not in whatever is looked for behind it.
  await expect
    .poll(
      async () =>
        (await termsButton(page).isVisible()) ||
        (await page.evaluate(() => Boolean(window.__frappScreen))),
      {
        message: "neither the Terms nor the Directory came up after signing in",
        timeout: 20_000,
      },
    )
    .toBe(true);
  await agreeToTermsIfAsked(page);
}

/** The Terms page's one button (`START_WORDS.agree`). */
export const termsButton = (page: Page) =>
  page.getByRole("button", { name: "Agree and continue" });

async function agreeToTermsIfAsked(page: Page) {
  const agree = termsButton(page);
  if (!(await agree.isVisible())) return;
  await agree.click();
  await agree.waitFor({ state: "detached" });
}

/**
 * Clears what the new app raises over a page on its own: the Terms (agreed
 * to, as above) and What's new.
 */
export async function dismissNewAppDialogs(page: Page) {
  await agreeToTermsIfAsked(page);
  const gotIt = page.getByRole("button", { name: "Got it" });
  if (await gotIt.isVisible().catch(() => false)) await gotIt.click();
  for (let tries = 0; tries < 3; tries += 1) {
    if (!(await page.getByRole("dialog").count())) return;
    await page.keyboard.press("Escape");
  }
}

/**
 * Marks every page of `context` as a browser with nothing more to say to the
 * demo account about having just signed in, before any of the app's code runs,
 * so "Your iPhone is still signed in" (`chat/signed-in-card.tsx`) stays out of
 * what a test looks at.
 */
export async function rememberDemoAccount(context: BrowserContext) {
  await context.addInitScript((userId) => {
    try {
      window.localStorage.setItem(
        "frapp.web.accounts-held",
        JSON.stringify([userId]),
      );
    } catch {
      // A page without storage may show the card instead.
    }
  }, DEMO_USER_ID);
}
