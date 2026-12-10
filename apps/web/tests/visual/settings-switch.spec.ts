import { expect, test, type Page, type Request } from "@playwright/test";
import { signInAsDemoPresident } from "./demo-sign-in";

/**
 * A Settings switch never asks the web server for a page (#7605).
 *
 * The new look is served from `/x` by a cookie rewrite and its Settings
 * routes are dynamic, so a `router.push` between two of its pages waited on
 * a `?_rsc` request first: 190 to 265 ms on staging before anything changed.
 * The window now moves between its pages with the History API
 * (`goWithinPage` in `lib/address/address.ts`) and reads its page from the
 * address, so a switch makes no document and no `_rsc` request. This walks
 * the nine pages #7605 measured and fails on the first switch that asks the
 * server, then checks Back, Forward, a reload, a pasted deep link and an
 * unknown page.
 *
 * **Signed in only, in the new look.** CI's harness has no session, so it
 * skips this; `settings-window.spec.tsx` and `address.spec.ts` pin the move
 * there. Against the demo seed (`scripts/demo/setup-demo.sh`) with the demo
 * president allowlisted in `new_frapp_preview` with the switch on, from
 * `apps/web` after a production build (`npm run build && npm run start`):
 *
 *   PLAYWRIGHT_BASE_URL=http://localhost:3000 SETTINGS_SWITCH_SIGN_IN=1 \
 *     npx playwright test settings-switch
 *
 * Deliberately counts requests, not milliseconds: a time limit would flake
 * on a busy machine, and the server hop is the fault being kept out.
 */

const SIGN_IN = process.env.SETTINGS_SWITCH_SIGN_IN === "1";

/** The nine pages #7605 timed on staging, by their names in the list. */
const PAGES = [
  ["Members and invites", "/settings/chapter/members"],
  ["Logs", "/settings/chapter/logs"],
  ["Roles and permissions", "/settings/chapter/roles"],
  ["Chapter chat", "/settings/chapter/chat"],
  ["Chapter profile", "/settings/chapter/profile"],
  ["Account", "/settings/account"],
  ["Points and hours", "/settings/chapter/points"],
  ["Chat", "/settings/chat"],
  ["Calendar", "/settings/chapter/calendar"],
] as const;

/**
 * A request for a page from the web server that a click waits on: a
 * document, or an RSC payload that isn't a `<Link>`'s fetch ahead (those
 * carry `next-router-prefetch` and run in the background). A *full* fetch
 * ahead (`usePrefetchPages`) carries no such header in Next 16.5, so one
 * made inside a watch would count here; the window makes its one (chat, for
 * closing) as it mounts, before any watch starts.
 */
function asksForPage(request: Request): boolean {
  if (request.resourceType() === "document") return true;
  return (
    new URL(request.url()).searchParams.has("_rsc") &&
    !request.headers()["next-router-prefetch"]
  );
}

/** Collects page requests from the moment it is called. */
function watchPageRequests(page: Page): () => string[] {
  const seen: string[] = [];
  const onRequest = (request: Request) => {
    if (asksForPage(request)) seen.push(request.url());
  };
  page.on("request", onRequest);
  return () => {
    page.off("request", onRequest);
    return seen;
  };
}

test.describe("Settings switches in the browser", () => {
  test.skip(!SIGN_IN, "needs a signed-in chapter: SETTINGS_SWITCH_SIGN_IN=1");
  test.setTimeout(120_000);

  test.beforeEach(async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width: 1440, height: 960 });
    await signInAsDemoPresident(page);
    await context.addCookies([
      {
        name: "frapp_new",
        value: "1",
        url: baseURL ?? "http://localhost:3000",
      },
    ]);
  });

  test("switches between the nine pages with no page request", async ({
    page,
  }) => {
    await page.goto("/settings/notifications", { waitUntil: "networkidle" });
    const nav = page.getByRole("navigation", { name: "Settings" });
    await expect(nav).toBeVisible();

    for (const [name, path] of PAGES) {
      const stop = watchPageRequests(page);
      await nav.getByRole("button", { name, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(
        nav.locator('[aria-current="page"]'),
        `${path} is the open page`,
      ).toHaveText(name);
      await page.waitForTimeout(300);
      expect(stop(), `switch to ${path} asked the web server`).toEqual([]);
    }
  });

  test("opens a search match and switches a feature page's tab in place", async ({
    page,
  }) => {
    await page.goto("/settings/notifications", { waitUntil: "networkidle" });
    const nav = page.getByRole("navigation", { name: "Settings" });

    let stop = watchPageRequests(page);
    await nav.getByRole("searchbox").fill("blocked");
    await page
      .getByRole("button", { name: /blocked/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/settings\/chat\?view=blocked$/);
    await page.waitForTimeout(300);
    expect(stop(), "a search match asked the web server").toEqual([]);

    await nav.getByRole("button", { name: "Calendar", exact: true }).click();
    await expect(page).toHaveURL(/\/settings\/chapter\/calendar$/);
    const tabs = page.getByRole("tab");
    await expect(tabs.first()).toBeVisible();
    stop = watchPageRequests(page);
    await tabs.nth(1).click();
    await expect(page).toHaveURL(/[?&]tab=/);
    await page.waitForTimeout(300);
    expect(stop(), "a tab switch asked the web server").toEqual([]);
  });

  test("Back, Forward, reload, a deep link and an unknown page", async ({
    page,
  }) => {
    await page.goto("/settings/account", { waitUntil: "networkidle" });
    const nav = page.getByRole("navigation", { name: "Settings" });
    const open = nav.locator('[aria-current="page"]');
    await nav.getByRole("button", { name: "Logs", exact: true }).click();
    await expect(open).toHaveText("Logs");

    const stop = watchPageRequests(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/settings\/account$/);
    await expect(open).toHaveText("Account");
    await page.goForward();
    await expect(page).toHaveURL(/\/settings\/chapter\/logs$/);
    await expect(open).toHaveText("Logs");
    expect(stop(), "Back and Forward asked the web server").toEqual([]);

    await page.reload({ waitUntil: "networkidle" });
    await expect(open).toHaveText("Logs");

    await page.goto("/settings/chapter/roles", { waitUntil: "networkidle" });
    await expect(open).toHaveText("Roles and permissions");

    const unknown = await page.goto("/settings/chapter/not-a-page");
    expect(unknown?.status()).toBe(404);
  });

  test("closes to chat", async ({ page }) => {
    await page.goto("/settings/account", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Close settings" }).click();
    await expect(page).toHaveURL(/\/chat/);
  });
});
