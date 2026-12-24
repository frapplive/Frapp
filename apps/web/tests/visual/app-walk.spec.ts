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
import { rememberDemoAccount } from "./demo-sign-in";

/**
 * The app, run for real, before a change merges (#8054, Paul 2026-12-15:
 * "every change I made in the last 48 hours has just broken something").
 *
 * Signed in to the demo chapter on a real stack (a disposable Supabase, the
 * API, a production build of the web app), in the new look, this opens the
 * sidebar's three pages and three channels, the three pages under More, and
 * nine Settings pages (`SIDEBAR`, `MORE`, `SETTINGS` and `MORE_SETTINGS`:
 * the lists are the coverage, nothing else is walked), and fails when:
 *
 * - a press opens no screen within 15 s, or another screen than it should;
 * - a screen shows an alert a member can see (an error card) where its
 *   content should be;
 * - a screen stalls: its content comes 5 s or more after the press, the
 *   app's own stall line (`MOVE_STALL_MS`, #8053);
 * - the page throws, or the API answers any `/v1/` request with a 5xx;
 * - a message sent in a channel is not there when a fresh browser opens it.
 *
 * It counts nothing: what each move asks of the network is
 * `request-budget.spec.ts`'s, which stays advisory because its counts still
 * differ by one between runs (#7901). Everything here is either there
 * or not, so it can block a merge.
 *
 * **Signed in only.** CI's `web-app-walk` job runs it
 * (`scripts/ci/web-walk.sh app-walk`). Locally, against the same
 * setup as `request-budget.spec.ts`:
 *
 *   PLAYWRIGHT_BASE_URL=http://localhost:3000 APP_WALK=1 \
 *     npx playwright test app-walk
 */

const RUN = process.env.APP_WALK === "1";

/**
 * The app's stall line (`MOVE_STALL_MS` in `@repo/observability`), restated:
 * this file is compiled for Playwright, outside the app's bundle. The walk
 * holds the whole wait to it, from the press to the content, which is
 * stricter than the app's report (that one starts when the screen comes up
 * loading): a press nothing answers for 5 s is as stuck to the member as a
 * skeleton that stays. On CI a move takes under half a second.
 */
const STALL_MS = 5_000;

/** The pages under the sidebar's More menu, and their screens. */
const MORE = [
  ["Directory", "members"],
  ["Recruitment", "rush"],
  ["Photos", "photos"],
] as const;

/**
 * Settings pages past the four the budget walk counts (`SETTINGS`): with
 * them, the nine #7605 timed. The list's other pages are not walked.
 */
const MORE_SETTINGS = [
  ["Logs", "settings/chapter/logs"],
  ["Chapter chat", "settings/chapter/chat"],
  ["Chapter profile", "settings/chapter/profile"],
  ["Points and hours", "settings/chapter/points"],
  ["Calendar", "settings/chapter/calendar"],
] as const;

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
 * An alert a member can see: an error card (`ErrorCard` in
 * `frapp/ui/states.tsx`) or a line of the same kind. Not Next's route
 * announcer, and not an alert only a screen reader gets, which is how the
 * connection symbol speaks when realtime is slow to join
 * (`shell/connection-mark.tsx`): the screen's content is there all the same.
 */
function alerts(page: Page) {
  return page.locator(
    '[role="alert"]:not(#__next-route-announcer__):not(.fr\\:sr-only)',
  );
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
    alerts(page),
    `${screen} shows an error where its content should be`,
  ).toHaveCount(0);
  expect(
    move.contentMs,
    `${screen} stalled: its content came ${Math.round(move.contentMs)} ms after the press`,
  ).toBeLessThan(STALL_MS);
  return move;
}

test.describe("The app, walked on a real stack", () => {
  test.skip(!RUN, "needs a signed-in chapter: APP_WALK=1");
  test.setTimeout(180_000);

  test("every walked screen shows its content, and none stalls or throws", async ({
    page,
  }) => {
    const faults = watchFaults(page);
    const api = watchApi(page);
    const signInResync = api.unreadResync();
    const sidebar = await openNewLook(page);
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

    for (const [name, screen] of MORE) {
      walked.push(
        await opens(page, screen, async () => {
          await sidebar
            .getByRole("button", { name: "More", exact: true })
            .click();
          await page.getByRole("menuitem", { name, exact: true }).click();
        }),
      );
    }

    await page.goto("/settings/notifications", { waitUntil: "networkidle" });
    const settings = page.getByRole("navigation", { name: "Settings" });
    await expect(settings).toBeVisible();
    await settled(page, /^settings\/notifications$/);
    for (const [name, screen] of [...SETTINGS, ...MORE_SETTINGS]) {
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
    expect(walked).toHaveLength(
      SIDEBAR.length + MORE.length + SETTINGS.length + MORE_SETTINGS.length,
    );
    expect(faults).toEqual([]);
  });

  test("a message sent in a channel is there for a fresh browser", async ({
    page,
    context,
    browser,
  }) => {
    const faults = watchFaults(page);
    const sidebar = await openNewLook(page);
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

    // A second browser, signed in by the first one's cookies and nothing
    // else. The page that sent the message keeps the channel's last rows on
    // the device (`lib/chat/use-first-chunk-cache.ts`) and would draw them
    // again after a reload, saved or not; this one has only what the server
    // holds.
    const fresh = await browser.newContext({
      viewport: { width: 1440, height: 960 },
    });
    try {
      await fresh.addCookies(await context.cookies());
      // Fresh for the channel's rows, not for the account: a browser new to
      // the account meets Welcome back (#6564) first.
      await rememberDemoAccount(fresh);
      const reader = await fresh.newPage();
      const readerFaults = watchFaults(reader);
      await reader.goto(page.url(), { waitUntil: "networkidle" });
      await settled(reader, /^chat\/channel$/);
      await expect(
        reader.getByText(words, { exact: true }),
        "the message that was sent is not there for a fresh browser",
      ).toBeVisible({ timeout: 15_000 });
      expect(readerFaults).toEqual([]);
    } finally {
      await fresh.close();
    }
    expect(faults).toEqual([]);
  });

  // Only a browser shows this: what is hidden can't take the focus, so a bar
  // that goes while the focus moves into it drops the keyboard's place.
  test("the keyboard reaches a message's bar, and gets its place back from a thread", async ({
    page,
  }) => {
    const sidebar = await openNewLook(page);
    await sidebar.getByRole("button", { name: /^general\b/ }).click();
    await settled(page, /^chat\/channel$/);

    await page.getByRole("textbox", { name: /^Message # general/ }).focus();
    const inRow = page.locator('[class~="fr:group"]:focus-within');
    await expect(async () => {
      await page.keyboard.press("Shift+Tab");
      await expect(inRow).not.toHaveCount(0, { timeout: 100 });
    }).toPass({ intervals: [0] });

    const thread = page.getByRole("button", { name: "Reply in a thread" });
    const onThread = thread.and(page.locator(":focus"));
    for (let tabs = 0; tabs < 20 && !(await onThread.count()); tabs += 1) {
      await page.keyboard.press("Tab");
      await expect(page.locator("body:focus"), "the focus is lost").toHaveCount(
        0,
      );
    }
    await expect(onThread).toBeVisible();

    await page.keyboard.press("Enter");
    const pane = page.getByRole("region", { name: /thread/i });
    await expect(pane).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(pane).toBeHidden();
    await expect(inRow).not.toHaveCount(0);
  });
});
