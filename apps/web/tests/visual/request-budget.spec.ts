import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { dismissNewAppDialogs, signInAsDemoPresident } from "./demo-sign-in";

/**
 * Request budgets for the new look's moves (#7604).
 *
 * Every move in the new look is timed from the press to its content
 * (`frapp/ui/content-ready.ts`), and the timer counts what the move asked of
 * the network on the way: page requests to the web server (`_rsc`) and API
 * reads. This walks the sidebar's pages and the Settings window twice, the
 * second time inside the 30 s the read cache keeps an answer, reads the moves
 * the page recorded on `window.__frappMoves`, and checks them against
 * `scripts/request-budgets.json` (`scripts/ci/request-budgets.mjs`): a count
 * above the file fails as a regression; one below it is printed, for a
 * recording run to bring the file down.
 *
 * **Signed in only, in the new look.** CI's `web-request-budget` job runs it
 * against the demo seed with the demo president in `new_frapp_preview`, after
 * a production build. Locally, the same setup as `settings-switch.spec.ts`:
 *
 *   PLAYWRIGHT_BASE_URL=http://localhost:3000 REQUEST_BUDGET=1 \
 *     npx playwright test request-budget
 *
 * `REQUEST_BUDGET_RECORD=1` writes the counts into the file instead of
 * checking them, keeping the higher of the file's and the run's;
 * `REQUEST_BUDGET_RECORD=lower` writes the run's, to bring the file down
 * after a fix. A new move over the budget gets the issue that owns it.
 */

const RUN = process.env.REQUEST_BUDGET === "1";
/** `1` keeps the higher of the file and the run; `lower` writes the run's. */
const RECORD = process.env.REQUEST_BUDGET_RECORD;
const FILE = fileURLToPath(
  new URL("../../../../scripts/request-budgets.json", import.meta.url),
);

/**
 * The sidebar's moves: its pages by their link names, then three channels,
 * whose names also carry an unread count until they are opened.
 */
const SIDEBAR: ReadonlyArray<["link" | "button", RegExp]> = [
  ["link", /^Calendar$/],
  ["link", /^Resources$/],
  ["link", /^Messages$/],
  ["button", /^general\b/],
  ["button", /^announcements\b/],
  ["button", /^exec\b/],
];

/** Settings pages, by their names in the Settings list. */
const SETTINGS = [
  "Account",
  "Members and invites",
  "Roles and permissions",
  "Chat",
] as const;

type Move = {
  from: string | null;
  to: string;
  responseMs: number;
  contentMs: number;
  pageRequests: number;
  apiReads: number;
};

type Measured = Move & { app: "web"; visit: "first" | "again" };

/**
 * Waits for the page's first screen to show its content, so the first press
 * isn't taken for the page still loading.
 */
async function settled(page: Page, screen: RegExp): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => window.__frappScreen ?? ""), {
      timeout: 15_000,
    })
    .toMatch(screen);
}

/**
 * A page load starts one read on its own clock: the chat inbox's join check
 * (`CHAT_JOIN_CHECK_MS`, 1 s after the realtime join, then 250 ms of
 * coalescing in `chat-activity.ts`) reads the unread counts again (#4961).
 * Left to run into the walk, it lands in whichever move is open when it
 * fires (#7931). The walk waits for it, up to `RESYNC_WAIT_MS` for a page
 * whose realtime never joins, and then for the API to settle.
 */
const RESYNC_WAIT_MS = 10_000;

/** How long the API must be idle, nothing asked and nothing in flight. */
const QUIET_MS = 1_000;

type ApiWatch = {
  /** How long the page has had no `/v1/` request open or started. */
  idleFor: () => number;
  /**
   * Resolves once the unread counts are read on their own route, which a
   * page load reads only inside its bootstrap: that is the join check's
   * read. Ask before the load, so the read can't come first.
   */
  unreadResync: () => Promise<void>;
};

function watchApi(page: Page): ApiWatch {
  const isApi = (url: string) => new URL(url).pathname.startsWith("/v1/");
  let open = 0;
  let last = Date.now();
  const ended = (request: { url: () => string }) => {
    if (!isApi(request.url())) return;
    open = Math.max(0, open - 1);
    last = Date.now();
  };
  page.on("request", (request) => {
    if (!isApi(request.url())) return;
    open += 1;
    last = Date.now();
  });
  page.on("requestfinished", ended);
  page.on("requestfailed", ended);
  return {
    idleFor: () => (open > 0 ? 0 : Date.now() - last),
    unreadResync: () =>
      page
        .waitForResponse(
          (response) =>
            new URL(response.url()).pathname === "/v1/channels/unread",
          { timeout: RESYNC_WAIT_MS },
        )
        .then(
          () => undefined,
          () => undefined,
        ),
  };
}

/** Waits for the load's own resync, then for the API to be idle. */
async function loaded(api: ApiWatch, resync: Promise<void>): Promise<void> {
  await resync;
  await expect
    .poll(() => api.idleFor(), { timeout: 30_000, intervals: [250] })
    .toBeGreaterThanOrEqual(QUIET_MS);
}

async function moveCount(page: Page): Promise<number> {
  return page.evaluate(() => window.__frappMoves?.length ?? 0);
}

/** Runs one press and returns the move it made, once its content is there. */
async function timedMove(page: Page, press: () => Promise<void>): Promise<Move> {
  const before = await moveCount(page);
  await press();
  await expect
    .poll(() => moveCount(page), { timeout: 15_000 })
    .toBeGreaterThan(before);
  // A move can end with a second record when an address settles twice; the
  // last one is the move the press made.
  return page.evaluate(() => {
    const moves = window.__frappMoves ?? [];
    return moves[moves.length - 1] as Move;
  });
}

test.describe("Request budgets for the new look's moves", () => {
  test.skip(!RUN, "needs a signed-in chapter: REQUEST_BUDGET=1");
  test.setTimeout(180_000);

  test("sidebar and Settings moves stay inside the budget file", async ({
    page,
    context,
    baseURL,
  }) => {
    const api = watchApi(page);
    const signInResync = api.unreadResync();
    await page.setViewportSize({ width: 1440, height: 960 });
    await signInAsDemoPresident(page);
    await context.addCookies([
      { name: "frapp_new", value: "1", url: baseURL ?? "http://localhost:3000" },
    ]);
    // The new app's own dialogs (its Terms prompt, the preview notice, What's
    // new) sit over the sidebar on a fresh seed; What's new opens once the
    // bootstrap read is in, so the page settles first.
    await page.waitForLoadState("networkidle");
    const sidebar = page.getByRole("navigation").first();
    const terms = page.getByRole("button", { name: "Agree and continue" });
    await expect(sidebar.or(terms)).toBeVisible({ timeout: 15_000 });
    await dismissNewAppDialogs(page);
    await expect(sidebar).toBeVisible({ timeout: 15_000 });
    await settled(page, /./);
    await dismissNewAppDialogs(page);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // A second visit counts as one only inside the read cache's 30 s; a
    // runner too slow for that fails as slow, never as a regression. Timed
    // from the walk's start, not each page's first visit: the screen a walk
    // starts on, and its reads, came before its first move.
    let walkAt = Date.now();
    const againInTime = (visit: "first" | "again") => {
      if (visit === "first") return;
      const since = Date.now() - walkAt;
      expect(
        since,
        `the second visit came ${since} ms after its walk began, past the 30 s the read cache keeps; the runner is too slow for this walk`,
      ).toBeLessThan(28_000);
    };
    // Every walk starts from the same screen, so its moves keep their keys.
    walkAt = Date.now();
    await sidebar.getByRole("link", { name: /^Messages$/ }).click();
    await settled(page, /^messages$/);
    // Each walk starts once the page's own loading has finished, so a read
    // on a clock that started with the page isn't counted into a move.
    await loaded(api, signInResync);

    const measured: Measured[] = [];
    for (const visit of ["first", "again"] as const) {
      for (const [role, name] of SIDEBAR) {
        againInTime(visit);
        const move = await timedMove(page, () =>
          sidebar.getByRole(role, { name }).click(),
        );
        measured.push({ ...move, app: "web", visit });
      }
    }

    const settingsResync = api.unreadResync();
    walkAt = Date.now();
    await page.goto("/settings/notifications", { waitUntil: "networkidle" });
    const settings = page.getByRole("navigation", { name: "Settings" });
    await expect(settings).toBeVisible();
    await settled(page, /^settings\/notifications$/);
    await loaded(api, settingsResync);
    for (const visit of ["first", "again"] as const) {
      for (const name of SETTINGS) {
        againInTime(visit);
        const move = await timedMove(page, () =>
          settings.getByRole("button", { name, exact: true }).click(),
        );
        measured.push({ ...move, app: "web", visit });
      }
    }

    console.log(
      measured
        .map(
          (m) =>
            `${m.visit.padEnd(5)} ${String(m.from).padEnd(22)} -> ${m.to.padEnd(28)} ` +
            `response ${m.responseMs} ms, content ${m.contentMs} ms, ` +
            `${m.pageRequests} page, ${m.apiReads} reads`,
        )
        .join("\n"),
    );

    const { checkMoves, recordMoves } = await import(
      "../../../../scripts/ci/request-budgets.mjs"
    );
    const file = JSON.parse(readFileSync(FILE, "utf8"));
    if (RECORD) {
      const recorded = recordMoves(file, measured, { lower: RECORD === "lower" });
      writeFileSync(FILE, `${JSON.stringify(recorded, null, 2)}\n`);
      return;
    }
    const { problems, lower } = checkMoves(file, measured);
    if (lower.length > 0) {
      console.log(`Lower in scripts/request-budgets.json:\n${lower.join("\n")}`);
    }
    expect(problems).toEqual([]);
  });
});
