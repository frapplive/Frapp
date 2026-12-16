import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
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

type Measured = Move & { app: "web"; visit: "first" | "again" };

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
    const sidebar = await openNewLook(page, context, baseURL);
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
      for (const [name] of SETTINGS) {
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
