/**
 * Every API read that goes out on the network, told to whoever is listening
 * (#7604): the click-to-content timer counts them into the move that is open
 * (`@repo/observability` `createMoveTimer`), so a screen's request budget is
 * read from the same count in CI and on staging.
 *
 * Counted where a request reaches the network (`fetchWithTimeout`), so a
 * read the first-screen or channel-open batch answers from its trip counts
 * once, with the trip, and a read answered without one counts not at all.
 * Only GET and HEAD: a move's writes (a send, a save) are not reads.
 *
 * The listener may return what to call when that read is answered (#8162):
 * the stall alarm tells "the network is slow" (reads still in flight) from
 * "the screen never let go of its skeleton" (none). `fetchWithTimeout` calls
 * it once, after the body is read or the request failed, was aborted or
 * timed out (a stream once its headers are in), with whether it succeeded:
 * a failed read is one a retry may now be waiting out.
 *
 * One listener: an app runs one timer. Setting it returns the way to take it
 * off again, which leaves a later listener in place.
 */
type ReadListener = () => ((ok: boolean) => void) | void;

let listener: ReadListener | null = null;

export function setApiReadListener(next: ReadListener): () => void {
  listener = next;
  return () => {
    if (listener === next) listener = null;
  };
}

const answered = (): void => undefined;

/**
 * Called for each request that goes out (`client.ts`). Returns what to call
 * once it is answered (or failed); calling it more than once does nothing.
 */
export function noteApiRequest(method: string): (ok: boolean) => void {
  if (method !== "GET" && method !== "HEAD") return answered;
  const done = listener?.();
  if (!done) return answered;
  let called = false;
  return (ok) => {
    if (called) return;
    called = true;
    done(ok);
  };
}
