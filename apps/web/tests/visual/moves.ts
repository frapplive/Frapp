import { expect, type BrowserContext, type Page } from "@playwright/test";
import { dismissNewAppDialogs, signInAsDemoPresident } from "./demo-sign-in";

/**
 * What the two signed-in walks of the new look share: `app-walk.spec.ts`
 * (every screen shows, none stalls, what is saved is kept) and
 * `request-budget.spec.ts` (what each move asks of the network). Both read
 * the moves the app's own click-to-content timer records on
 * `window.__frappMoves` (`frapp/ui/content-ready.ts`), so a walk and staging
 * measure the same thing.
 */

/**
 * The sidebar's moves: its pages by their link names, then three channels,
 * whose names also carry an unread count until they are opened. Each with
 * the screen it opens, as the app's timer names it.
 */
export const SIDEBAR: ReadonlyArray<
  readonly ["link" | "button", RegExp, string]
> = [
  ["link", /^Calendar$/, "events"],
  ["link", /^Resources$/, "documents"],
  ["link", /^Messages$/, "messages"],
  ["button", /^general\b/, "chat/channel"],
  ["button", /^announcements\b/, "chat/channel"],
  ["button", /^exec\b/, "chat/channel"],
];

/** Settings pages, by their names in the Settings list, and their screens. */
export const SETTINGS = [
  ["Account", "settings/account"],
  ["Members and invites", "settings/chapter/members"],
  ["Roles and permissions", "settings/chapter/roles"],
  ["Chat", "settings/chat"],
] as const;

export type Move = {
  from: string | null;
  to: string;
  responseMs: number;
  contentMs: number;
  pageRequests: number;
  apiReads: number;
};

/**
 * Waits for the page's first screen to show its content, so the first press
 * isn't taken for the page still loading.
 */
export async function settled(page: Page, screen: RegExp): Promise<void> {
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

export type ApiWatch = {
  /** How long the page has had no `/v1/` request open or started. */
  idleFor: () => number;
  /**
   * Resolves once the unread counts are read on their own route, which a
   * page load reads only inside its bootstrap: that is the join check's
   * read. Ask before the load, so the read can't come first.
   */
  unreadResync: () => Promise<void>;
};

export function watchApi(page: Page): ApiWatch {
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
export async function loaded(
  api: ApiWatch,
  resync: Promise<void>,
): Promise<void> {
  await resync;
  await expect
    .poll(() => api.idleFor(), { timeout: 30_000, intervals: [250] })
    .toBeGreaterThanOrEqual(QUIET_MS);
}

async function moveCount(page: Page): Promise<number> {
  return page.evaluate(() => window.__frappMoves?.length ?? 0);
}

/** Runs one press and returns the move it made, once its content is there. */
export async function timedMove(
  page: Page,
  press: () => Promise<void>,
): Promise<Move> {
  const before = await moveCount(page);
  await press();
  await expect
    .poll(() => moveCount(page), {
      message: "no screen showed its content within 15 s of the press",
      timeout: 15_000,
    })
    .toBeGreaterThan(before);
  // A move can end with a second record when an address settles twice; the
  // last one is the move the press made.
  return page.evaluate(() => {
    const moves = window.__frappMoves ?? [];
    return moves[moves.length - 1] as Move;
  });
}

/**
 * Signs in as the demo president at desktop width, with the cookie that
 * serves the new look. The page is still wherever sign-in left it.
 */
export async function signInToNewLook(
  page: Page,
  context: BrowserContext,
  baseURL: string | undefined,
): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 960 });
  await signInAsDemoPresident(page);
  await context.addCookies([
    { name: "frapp_new", value: "1", url: baseURL ?? "http://localhost:3000" },
  ]);
}

/**
 * Signs in and leaves the page on the new look with nothing over it: its own
 * dialogs (its Terms prompt, the preview notice, What's new) sit over the
 * sidebar on a fresh seed. What's new opens once the bootstrap read is in,
 * so the page settles first. Returns the sidebar.
 */
export async function openNewLook(
  page: Page,
  context: BrowserContext,
  baseURL: string | undefined,
) {
  await signInToNewLook(page, context, baseURL);
  await page.waitForLoadState("networkidle");
  const sidebar = page.getByRole("navigation").first();
  const terms = page.getByRole("button", { name: "Agree and continue" });
  // A fresh browser is a new one to the account: Welcome back comes first.
  const welcomeBack = page.getByRole("heading", { name: /^Welcome back/ });
  await expect(sidebar.or(terms).or(welcomeBack)).toBeVisible({
    timeout: 15_000,
  });
  await dismissNewAppDialogs(page);
  await expect(sidebar).toBeVisible({ timeout: 15_000 });
  await settled(page, /./);
  await dismissNewAppDialogs(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  return sidebar;
}
