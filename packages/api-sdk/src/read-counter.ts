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
 * One listener: an app runs one timer. Setting it returns the way to take it
 * off again, which leaves a later listener in place.
 */
type ReadListener = () => void;

let listener: ReadListener | null = null;

export function setApiReadListener(next: ReadListener): () => void {
  listener = next;
  return () => {
    if (listener === next) listener = null;
  };
}

/** Called for each request that goes out (`client.ts`). */
export function noteApiRequest(method: string): void {
  if (method !== "GET" && method !== "HEAD") return;
  listener?.();
}
