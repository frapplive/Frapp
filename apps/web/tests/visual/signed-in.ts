import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";

import { dismissNewAppDialogs, signInAsDemoPresident } from "./demo-sign-in";

/**
 * Whether this run has a signed-in demo chapter behind it: the `web-app-walk`
 * job's stack (`scripts/ci/web-walk.sh app-walk`, which sets
 * `APP_WALK=1`), or the same stack run by hand with `FLOOR_SIGN_IN=1`.
 *
 * Since the flip (#6460) every page past sign-in is the new Frapp, whose
 * gate draws only an empty frame until the account's reads answer, so wait
 * on `window.__frappScreen` (`openScreen`), never on `main` or a heading.
 * The floor suites measure their pages signed in, on that stack, and skip in
 * the sessionless `web-responsive-floor` job.
 */
export const SIGNED_IN =
  process.env.APP_WALK === "1" || process.env.FLOOR_SIGN_IN === "1";

type SavedState = Awaited<ReturnType<BrowserContext["storageState"]>>;

/**
 * Signs in once for the whole file as the demo president and puts that
 * session in every test's browser: a password sign-in per test spends the
 * local auth server's rate limit.
 */
export function useDemoSession(test: typeof base) {
  let saved: SavedState | null = null;

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    await signInAsDemoPresident(page);
    await dismissNewAppDialogs(page);
    saved = await context.storageState();
    await context.close();
  });

  test.beforeEach(async ({ context }) => {
    if (!saved) return;
    await context.addCookies(saved.cookies);
    const origins = saved.origins;
    await context.addInitScript((kept) => {
      for (const origin of kept) {
        if (origin.origin !== window.location.origin) continue;
        for (const { name, value } of origin.localStorage) {
          window.localStorage.setItem(name, value);
        }
      }
    }, origins);
  });
}

/**
 * Opens `route` and waits until the new look's screen there shows its
 * content (`window.__frappScreen`, `frapp/ui/content-ready.ts`). The
 * session's own dialogs were cleared at sign-in; nothing is dismissed here,
 * since Escape would close a page that is a window of its own (Settings).
 */
export async function openScreen(page: Page, route: string): Promise<void> {
  await page.goto(route);
  await expect
    .poll(() => page.evaluate(() => window.__frappScreen ?? ""), {
      message: `${route} never showed its content`,
      timeout: 20_000,
    })
    .not.toBe("");
  // A redirect to sign-in or out of the shell would measure another page.
  const path = route.split("?")[0]!;
  await expect(page).toHaveURL(
    new RegExp(`${path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:[/?#].*)?$`),
  );
  await expect(page.locator("main")).toBeVisible();
}
