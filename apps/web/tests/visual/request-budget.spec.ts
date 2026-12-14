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
 * How long the page must ask the API nothing before the walk times a move:
 * past the chat inbox's join check (`CHAT_JOIN_CHECK_MS`, 1 s, plus its
 * 250 ms coalescing in `chat-activity.ts`), which reads the unread counts
 * again about 1.5 s after a page loads (#4961). Left to run into the walk,
 * that read lands in whichever move is open when it fires (#7931).
 */
const QUIET_MS = 2_500;

/**
 * Notes when the page last asked the API for anything, for `quiet`. Set up
 * once, before the page loads.
 */
function watchApi(page: Page): () => number {
  let last = Date.now();
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/v1/")) last = Date.now();
  });
  return () => last;
}

/** Waits until the page has asked the API nothing for `QUIET_MS`. */
async function quiet(lastApiRequest: () => number): Promise<void> {
  await expect
    .poll(() => Date.now() - lastApiRequest(), {
      timeout: 30_000,
      intervals: [250],
    })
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
    const lastApiRequest = watchApi(page);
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
    // Every walk starts from the same screen, so its moves keep their keys.
    await sidebar.getByRole("link", { name: /^Messages$/ }).click();
    await settled(page, /^messages$/);
    // Each walk starts once the page's own loading has finished, so a read
    // on a clock that started with the page isn't counted into a move.
    await quiet(lastApiRequest);

    const measured: Measured[] = [];
    // A second visit counts as one only inside the read cache's 30 s; a
    // runner too slow for that fails as slow, never as a regression.
    const firstAt: number[] = [];
    const visitAt = (visit: "first" | "again", index: number) => {
      if (visit === "first") {
        firstAt[index] = Date.now();
        return;
      }
      const since = Date.now() - (firstAt[index] ?? 0);
      expect(
        since,
        `the second visit came ${since} ms after the first, past the 30 s the read cache keeps; the runner is too slow for this walk`,
      ).toBeLessThan(28_000);
    };
    for (const visit of ["first", "again"] as const) {
      for (const [index, [role, name]] of SIDEBAR.entries()) {
        visitAt(visit, index);
        const move = await timedMove(page, () =>
          sidebar.getByRole(role, { name }).click(),
        );
        measured.push({ ...move, app: "web", visit });
      }
    }

    await page.goto("/settings/notifications", { waitUntil: "networkidle" });
    const settings = page.getByRole("navigation", { name: "Settings" });
    await expect(settings).toBeVisible();
    await settled(page, /^settings\/notifications$/);
    await quiet(lastApiRequest);
    for (const visit of ["first", "again"] as const) {
      for (const [index, name] of SETTINGS.entries()) {
        visitAt(visit, SIDEBAR.length + index);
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
