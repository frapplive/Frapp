import { expect, test, type Page } from "@playwright/test";
import {
  SETTINGS,
  SIDEBAR,
  loaded,
  openNewLook,
  settled,
  timedMove,
  watchApi,
  type Move,
} from "./moves";

/**
 * The app, run for real, before a change merges (#8054, Paul 2026-12-15:
 * "every change I made in the last 48 hours has just broken something").
 *
 * Signed in to the demo chapter on a real stack (a disposable Supabase, the
 * API, a production build of the web app), in the new look, this walks the
 * sidebar's pages, three channels and the Settings window, and fails when:
 *
 * - a screen never shows its content, or shows an error card in its place;
 * - a screen stalls: its content comes more than the app's own stall line
 *   after the page answered the press (`MOVE_STALL_MS`, #8053);
 * - the page throws, or the API answers a read with a 5xx;
 * - a message sent in a channel is not there after a reload.
 *
 * It counts nothing: what each move asks of the network is
 * `request-budget.spec.ts`'s, which stays advisory because its counts still
 * differ by one between runs (#7901, #7971). Everything here is either there
 * or not, so it can block a merge.
 *
 * **Signed in only.** CI's `web-app-walk` job runs it
 * (`scripts/ci/web-walk-stack.sh app-walk`). Locally, against the same
 * setup as `request-budget.spec.ts`:
 *
 *   PLAYWRIGHT_BASE_URL=http://localhost:3000 APP_WALK=1 \
 *     npx playwright test app-walk
 */

const RUN = process.env.APP_WALK === "1";

/**
 * The app's stall line (`MOVE_STALL_MS` in `@repo/observability`), restated:
 * this file is compiled for Playwright, outside the app's bundle. On CI a
 * move takes under half a second, so the line is far from any noise.
 */
const STALL_MS = 5_000;

/** What went wrong on the page while it was walked, for the failure to name. */
function watchFaults(page: Page): string[] {
  const faults: string[] = [];
  page.on("pageerror", (error) => {
    faults.push(`the page threw: ${error.message}`);
  });
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.pathname.startsWith("/v1/") && response.status() >= 500) {
      faults.push(
        `${response.request().method()} ${url.pathname} answered ${response.status()}`,
      );
    }
  });
  return faults;
}

/**
 * An error card on the page (`ErrorCard` in `frapp/ui/states.tsx`, an alert).
 * Next's own route announcer is an alert too, and is not one of ours.
 */
function errorCards(page: Page) {
  return page.locator('[role="alert"]:not(#__next-route-announcer__)');
}

/** One walked press: the screen it should open, and the move it made. */
async function opens(
  page: Page,
  screen: string,
  press: () => Promise<void>,
): Promise<Move> {
  const move = await timedMove(page, press);
  expect(move.to, `the press should have opened ${screen}`).toBe(screen);
  await expect(
    errorCards(page),
    `${screen} shows an error card where its content should be`,
  ).toHaveCount(0);
  const loading = move.contentMs - move.responseMs;
  expect(
    loading,
    `${screen} stalled: its content came ${Math.round(loading)} ms after the page answered`,
  ).toBeLessThan(STALL_MS);
  return move;
}

test.describe("The app, walked on a real stack", () => {
  test.skip(!RUN, "needs a signed-in chapter: APP_WALK=1");
  test.setTimeout(180_000);

  test("every walked screen shows its content, and none stalls or throws", async ({
    page,
    context,
    baseURL,
  }) => {
    const faults = watchFaults(page);
    const api = watchApi(page);
    const signInResync = api.unreadResync();
    const sidebar = await openNewLook(page, context, baseURL);
    await sidebar.getByRole("link", { name: /^Messages$/ }).click();
    await settled(page, /^messages$/);
    await loaded(api, signInResync);

    const walked: Move[] = [];
    for (const [role, name, screen] of SIDEBAR) {
      walked.push(
        await opens(page, screen, () =>
          sidebar.getByRole(role, { name }).click(),
        ),
      );
    }

    await page.goto("/settings/notifications", { waitUntil: "networkidle" });
    const settings = page.getByRole("navigation", { name: "Settings" });
    await expect(settings).toBeVisible();
    await settled(page, /^settings\/notifications$/);
    for (const [name, screen] of SETTINGS) {
      walked.push(
        await opens(page, screen, () =>
          settings.getByRole("button", { name, exact: true }).click(),
        ),
      );
    }

    console.log(
      walked
        .map(
          (m) =>
            `${String(m.from).padEnd(26)} -> ${m.to.padEnd(26)} ` +
            `content ${Math.round(m.contentMs)} ms`,
        )
        .join("\n"),
    );
    expect(walked).toHaveLength(SIDEBAR.length + SETTINGS.length);
    expect(faults).toEqual([]);
  });

  test("a message sent in a channel is still there after a reload", async ({
    page,
    context,
    baseURL,
  }) => {
    const faults = watchFaults(page);
    const sidebar = await openNewLook(page, context, baseURL);
    await sidebar.getByRole("button", { name: /^general\b/ }).click();
    await settled(page, /^chat\/channel$/);

    // Unlike anything the seed holds, and unlike another run's.
    const words = `Walk check ${Date.now().toString(36)}`;
    const composer = page.getByRole("textbox", { name: /^Message # general/ });
    await composer.click();
    await composer.fill(words);
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        /^\/v1\/channels\/[^/]+\/messages$/.test(
          new URL(response.url()).pathname,
        ),
      { timeout: 15_000 },
    );
    await composer.press("Enter");
    expect((await saved).status(), "the API saved the message").toBeLessThan(
      300,
    );
    await expect(page.getByText(words, { exact: true })).toBeVisible();

    // A fresh load reads the channel from the server: what shows now is
    // what was saved, not what this page drew when it sent.
    await page.reload({ waitUntil: "networkidle" });
    await settled(page, /^chat\/channel$/);
    await expect(
      page.getByText(words, { exact: true }),
      "the message that was sent is gone after a reload",
    ).toBeVisible({ timeout: 15_000 });
    expect(faults).toEqual([]);
  });
});
