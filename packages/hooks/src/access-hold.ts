/**
 * Holds the app's requests while a saved copy is on screen and the access
 * check is still out (#8691). Paul's rule for drawing before the check
 * (2026-12-22): "Nothing new loads until the check passes."
 *
 * While it is held, only the check's own reads go out. Every other request
 * waits, a write too, and an answer already on its way isn't handed over, so
 * the screen stays what this device last showed. The gate that starts the
 * hold ends it (`useKeptGate`): `allow` lets everything through at once, and
 * `refuse` fails what waited as cancelled, so nothing reads it as an outage.
 *
 * One per running app, as the session is: both clients ask it per request.
 */

/** What the gate itself asks, which never waits for the gate. */
const CHECK_ROUTES: ReadonlySet<string> = new Set([
  "/v1/chapters",
  "/v1/chapters/current",
  "/v1/chapters/{id}/activate",
  "/v1/users/me",
  "/v1/users/me/permissions",
  "/v1/users/me/legal-acceptance",
  "/v1/users/me/devices",
]);

type Hold = {
  over: Promise<void>;
  allow: () => void;
  refuse: () => void;
};

let hold: Hold | null = null;

/** Starts holding; does nothing when it already is. */
export function startAccessHold(): void {
  if (hold) return;
  let allow = () => undefined as void;
  let refuse = () => undefined as void;
  const over = new Promise<void>((resolve, reject) => {
    allow = resolve;
    refuse = () => {
      const error = new Error("The access check refused this");
      error.name = "AbortError";
      reject(error);
    };
  });
  // Nothing may be waiting when it is refused.
  over.catch(() => undefined);
  hold = { over, allow, refuse };
}

/** Ends the hold: what waited goes on, or fails as cancelled. */
export function endAccessHold(allowed: boolean): void {
  const ending = hold;
  hold = null;
  if (allowed) ending?.allow();
  else ending?.refuse();
}

/** What a request for `route` waits for, or null when it may go now. */
export function accessHoldFor(route: string): Promise<void> | null {
  return hold && !CHECK_ROUTES.has(route) ? hold.over : null;
}
