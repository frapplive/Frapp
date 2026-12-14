import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { signInAsDemoPresident } from "./demo-sign-in";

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
 * above the file is a regression, one below it means the file must come down.
 *
 * **Signed in only, in the new look.** CI's `web-request-budget` job runs it
 * against the demo seed with the demo president in `new_frapp_preview`, after
 * a production build. Locally, the same setup as `settings-switch.spec.ts`:
 *
 *   PLAYWRIGHT_BASE_URL=http://localhost:3000 REQUEST_BUDGET=1 \
 *     npx playwright test request-budget
 *
 * `REQUEST_BUDGET_RECORD=1` writes the measured counts into the file instead
 * of checking them, naming #7606 on a new move over the budget.
 */

const RUN = process.env.REQUEST_BUDGET === "1";
const RECORD = process.env.REQUEST_BUDGET_RECORD === "1";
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

async function moveCount(page: Page): Promise<number> {
  return page.evaluate(() => window.__frappMoves?.length ?? 0);
}

/** Runs one press and returns the move it made, once its content is there. */
async function timedMove(page: Page, press: () => Promise<void>): Promise<Move> {
  const before = await moveCount(page);
  await press();
  await expect
    .poll(() => moveCount(page), { timeout: 15_000 })
    .toBeGreaterThan(before)
    .catch(async (error) => {
      console.log("DEBUG", page.url(), JSON.stringify(await page.evaluate(() => window.__frappMoves)));
      throw error;
    });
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
    await page.setViewportSize({ width: 1440, height: 960 });
    await signInAsDemoPresident(page);
    await context.addCookies([
      { name: "frapp_new", value: "1", url: baseURL ?? "http://localhost:3000" },
    ]);
    // The sign-in leaves an account previewing the new look on its home,
    // which asks a seeded login to agree to the Terms first (#2302).
    await page.waitForLoadState("networkidle");
    const terms = page.getByRole("region", { name: /Agree to the Terms/ });
    if (await terms.isVisible().catch(() => false)) {
      await terms.getByRole("checkbox").check();
      await terms.getByRole("button", { name: "Agree and continue" }).click();
      await expect(terms).toBeHidden({ timeout: 15_000 });
    }
    // The preview's first-visit notice.
    const notice = page.getByRole("button", { name: "Got it" });
    if (await notice.isVisible().catch(() => false)) await notice.click();
    const sidebar = page.getByRole("navigation").first();
    await expect(sidebar).toBeVisible();

    const measured: Measured[] = [];
    for (const visit of ["first", "again"] as const) {
      for (const [role, name] of SIDEBAR) {
        const move = await timedMove(page, () =>
          sidebar.getByRole(role, { name }).click(),
        );
        measured.push({ ...move, app: "web", visit });
      }
    }

    await page.goto("/settings/notifications", { waitUntil: "networkidle" });
    const settings = page.getByRole("navigation", { name: "Settings" });
    await expect(settings).toBeVisible();
    for (const visit of ["first", "again"] as const) {
      for (const name of SETTINGS) {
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
      writeFileSync(
        FILE,
        `${JSON.stringify(recordMoves(file, measured, "#7606"), null, 2)}\n`,
      );
      return;
    }
    expect(checkMoves(file, measured)).toEqual([]);
  });
});
