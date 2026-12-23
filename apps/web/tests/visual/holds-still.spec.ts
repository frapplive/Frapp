import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { FRAME_STORAGE_KEY } from "../../lib/shell-cache/frame-copy";
import { SHELL_CACHE_ROOT } from "../../lib/shell-cache/shell-cache-clear";
import { watchApi } from "./moves";
import { SIGNED_IN, openScreen, useDemoSession } from "./signed-in";

/**
 * Nothing already drawn moves while a page loads (#7607; rulebook,
 * "Waiting is quiet and nothing moves").
 *
 * Each page is opened with its API reads landing apart, so a part drawn
 * without holding the place of one still coming pushes what is under it, and
 * the browser reports it as a layout shift. On a fast local API every read
 * lands within a frame or two and the push is never seen, which is why the
 * delays are the test's own: fixed per read, so a failure repeats.
 *
 * The browser has opened the app once before, as a member's has: the
 * sidebar's sections hold the height that visit kept (`home-places.ts`). A
 * browser that kept none draws them with the channels, which has a test of
 * its own.
 *
 * To fix a failure: the pieces named in it moved, so what landed above them
 * has to hold its place while its read is out, with bars of its own shape or
 * by waiting for the parts beside it (`onFirstTry`). Signed in, on
 * `web-app-walk`'s stack; it skips in `web-responsive-floor`.
 */

/** The demo seed's own ids (`demoIds` in `scripts/demo/seed-demo.mjs`). */
const EXEC_CHANNEL = "c0ffee00-0000-4000-8000-4000000000b5";
const PAST_MEETING = "c0ffee00-0000-4000-8000-3000000000f1";

const PAGES = [
  "/chat",
  `/chat?channel=${EXEC_CHANNEL}`,
  "/messages",
  "/events",
  `/events?event=${PAST_MEETING}`,
  "/documents",
  "/rush",
  "/members",
  "/profile",
  // The demo chapter has no Frapp Intelligence, so `/ask` sends it here (#8548).
  "/new",
  "/settings/notifications",
  "/settings/chapter/members",
] as const;

/**
 * What still counts as holding still. A header button or a setting's value
 * that lands and changes width scores under 0.0002. One 24px line pushing a
 * card in a side pane scores about 0.002, and the sidebar's channels no more
 * than 0.004: what moves is a small part of the window.
 */
const MOST_SHIFT = 0.001;

/** Lands each API read at a time of its own, `share` of the whole delay. */
async function landApart(context: BrowserContext, share = 1): Promise<void> {
  await context.route("**/v1/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    await new Promise((land) => setTimeout(land, delayOf(pathname) * share));
    // The page may have gone while its read waited.
    await route.continue().catch(() => {});
  });
}

/** When a read lands: 100 to 800 ms, by its path, the same every run. */
function delayOf(pathname: string): number {
  let sum = 0;
  for (const letter of pathname) sum = (sum * 31 + letter.charCodeAt(0)) % 997;
  return 100 + (sum % 8) * 100;
}

type Shift = { at: number; value: number; moved: string[] };

async function watchShifts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const shifts: Shift[] = [];
    Object.assign(window, { __shifts: shifts });
    const place = (rect: DOMRectReadOnly) =>
      `${Math.round(rect.x)},${Math.round(rect.y)} ${Math.round(rect.width)}x${Math.round(rect.height)}`;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        value: number;
        sources: {
          node: Node | null;
          previousRect: DOMRectReadOnly;
          currentRect: DOMRectReadOnly;
        }[];
      })[]) {
        shifts.push({
          at: Math.round(entry.startTime),
          value: entry.value,
          moved: entry.sources.map(
            ({ node, previousRect, currentRect }) =>
              `"${(node?.textContent ?? "").trim().slice(0, 30)}" from ${place(previousRect)} to ${place(currentRect)}`,
          ),
        });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}

/** Opens `path` in a page of its own, and says how far what it drew moved. */
async function shiftsOf(
  context: BrowserContext,
  path: string,
): Promise<{ total: number; told: string }> {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await watchShifts(page);
  const api = watchApi(page);
  await openScreen(page, path);
  // Longer than the longest delay, so a read that starts another is waited for.
  await expect
    .poll(api.idleFor, { timeout: 30_000, intervals: [100] })
    .toBeGreaterThan(900);
  const shifts = await page.evaluate(
    () => (window as unknown as { __shifts: Shift[] }).__shifts,
  );
  await page.close();
  return {
    total: shifts.reduce((sum, shift) => sum + shift.value, 0),
    told: shifts
      .map((shift) => `  at ${shift.at} ms: ${shift.moved.join("; ")}`)
      .join("\n"),
  };
}

/** Opens every page, so many at a time. */
async function everyPageHoldsStill(
  context: BrowserContext,
  atOnce: number,
): Promise<void> {
  const left = [...PAGES];
  const lane = async () => {
    for (let path = left.shift(); path; path = left.shift()) {
      const { total, told } = await shiftsOf(context, path);
      expect
        .soft(total, `${path} moved while it loaded:\n${told}`)
        .toBeLessThan(MOST_SHIFT);
    }
  };
  await Promise.all(Array.from({ length: atOnce }, lane));
}

test.describe("a page holds still while it loads", () => {
  test.skip(
    !SIGNED_IN,
    "needs a signed-in chapter: APP_WALK=1 or FLOOR_SIGN_IN=1",
  );
  test.setTimeout(120_000);
  useDemoSession(test);

  test("nothing drawn moves as the reads land", async ({ context }) => {
    const first = await context.newPage();
    await openScreen(first, "/chat");
    await expect.poll(watchApi(first).idleFor).toBeGreaterThan(1_000);
    await first.close();

    await landApart(context);
    await everyPageHoldsStill(context, 3);
  });

  test("nor on a browser's first visit", async ({ context }) => {
    // Signing in opened the app once, which kept a copy: forget it.
    await context.addInitScript(
      (kept) => {
        for (const key of Object.keys(localStorage))
          if (kept.some((start) => key.startsWith(start)))
            localStorage.removeItem(key);
      },
      [SHELL_CACHE_ROOT, FRAME_STORAGE_KEY],
    );
    // Within the second the channels wait for the sections over them
    // (`FIRST_VISIT_WAIT_MS`), and one page at a time: beside another, a page
    // would find what that one just kept.
    await landApart(context, 0.5);
    await everyPageHoldsStill(context, 1);
  });
});
