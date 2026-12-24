/**
 * Holds the app's requests while a saved copy is on screen and the access
 * check is still out (#8691). Paul's rule for drawing before the check
 * (2026-12-22): "Nothing new loads until the check passes."
 *
 * While it is held, only the check's own reads go out. Every other request
 * waits, a write too, and an answer already on its way isn't handed over, so
 * the screen stays what this device last showed. One read may be sent
 * meanwhile (`SENT_AHEAD_ROUTES`), and its answer is held like any other. The
 * gate that starts the hold ends it (`useKeptGate`): `allow` lets everything
 * through at once, and `refuse` fails what waited, and what was out, as
 * cancelled, so nothing reads it as an outage.
 *
 * One per running app, as the session is: both clients ask it per request.
 */

/** What never waits for the gate: its own reads, and the release ring's. */
const CHECK_ROUTES: ReadonlySet<string> = new Set([
  "/v1/chapters",
  "/v1/chapters/current",
  "/v1/chapters/{id}/activate",
  "/v1/users/me",
  "/v1/users/me/permissions",
  "/v1/users/me/legal-acceptance",
  "/v1/users/me/devices",
  // Which build this browser or phone runs, not anything of the chapter's:
  // web moves to its ring only in the shell's first moments
  // (`follow-release-ring.ts`), so this can't wait for the check.
  "/v1/users/me/release-ring",
]);

/**
 * What may be sent while the check is out, its answer kept back until the
 * check passes: the chat a tapped notification opens (Paul, 2026-12-24,
 * #8982), so its message is on its way while the check runs. The phone's
 * `readTappedChat` is the only caller that asks for this route by name; a
 * channel opened any other way reads its parts on their own routes, which
 * wait. The pick covers that one read, so a second route here is a new ask.
 */
const SENT_AHEAD_ROUTES: ReadonlySet<string> = new Set([
  "/v1/channels/{id}/open",
]);

type Hold = {
  over: Promise<void>;
  allow: () => void;
  refuse: () => void;
};

let hold: Hold | null = null;
/** How many holds were refused, so an answer sent for before one is dropped. */
let refusals = 0;

/** What a held request fails with when the check refuses. */
class AccessRefusedError extends Error {
  // The name the client reads as "the app cancelled this itself".
  override name = "AbortError";
  constructor() {
    super("The access check refused this");
  }
}

/**
 * Whether a call failed because the check refused it. Never retried: the hold
 * is over by then, so a retry would go out past the refusal.
 */
export function isAccessRefusal(error: unknown): boolean {
  return error instanceof AccessRefusedError;
}

/** Starts holding; does nothing when it already is. */
export function startAccessHold(): void {
  if (hold) return;
  let allow = () => undefined as void;
  let refuse = () => undefined as void;
  const over = new Promise<void>((resolve, reject) => {
    allow = resolve;
    refuse = () => reject(new AccessRefusedError());
  });
  // Nothing may be waiting when it is refused.
  over.catch(() => undefined);
  hold = { over, allow, refuse };
}

/** Ends the hold: what waited goes on, or fails as cancelled. */
export function endAccessHold(allowed: boolean): void {
  const ending = hold;
  hold = null;
  if (!ending) return;
  if (allowed) {
    ending.allow();
  } else {
    refusals += 1;
    ending.refuse();
  }
}

/** What a write that bypasses the API client waits for, or null to go now. */
export function accessHold(): Promise<void> | null {
  return hold?.over ?? null;
}

/** What one call waits for; null where it may go on now. */
export interface CallHold {
  /** Before it is sent. */
  send: Promise<void> | null;
  /**
   * Before its answer is handed over: asked once the answer is in. It fails
   * when a check has refused since the call was made, even one that is over by
   * then, so a slow answer can't land behind a refusal.
   */
  answer: () => Promise<void> | null;
}

/** What a call to `route` waits for, or null when nothing holds it. */
export function accessHoldFor(route: string): CallHold | null {
  if (CHECK_ROUTES.has(route)) return null;
  const refusedBefore = refusals;
  return {
    send: SENT_AHEAD_ROUTES.has(route) ? null : accessHold(),
    answer: () =>
      refusals === refusedBefore
        ? accessHold()
        : Promise.reject(new AccessRefusedError()),
  };
}
