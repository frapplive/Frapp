/**
 * One upload-links request for a whole pick (Paul, 2026-12-21, #8530).
 *
 * Every link route allows ten requests a minute, and a message holds ten
 * photos, so asking once per photo ran out after one full pick. Each file of
 * a pick still asks for its own link when it is ready (`mint`), but the asks
 * are held until every file has asked or dropped out, then go as one
 * `POST /v1/channels/{id}/upload-urls`, and each file gets its own ticket
 * back. A file that never asks (refused by the gate, removed, failed before
 * its link) must `drop`, or the others wait for it.
 *
 * It holds no slot of its own: a caller that limits how many files upload at
 * once must start every file's ask outside that limit, or the files waiting
 * for a slot hold up the ones holding one.
 */
export type PickUploadLinks<Body, Ticket> = {
  /**
   * The link for file `index`, once every file of the pick has asked. With
   * `signal`, the file stops waiting when it is removed; its ask still goes.
   */
  mint: (index: number, body: Body, signal?: AbortSignal) => Promise<Ticket>;
  /** File `index` won't ask: the rest go without it. */
  drop: (index: number) => void;
};

export function pickUploadLinks<Body, Ticket>(
  count: number,
  requestAll: (bodies: Body[]) => Promise<readonly Ticket[]>,
): PickUploadLinks<Body, Ticket> {
  type Ask = {
    body: Body;
    resolve: (ticket: Ticket) => void;
    reject: (error: unknown) => void;
  };
  const asks = new Map<number, Ask>();
  const dropped = new Set<number>();
  let sent = false;

  const flush = () => {
    if (sent || asks.size + dropped.size < count) return;
    sent = true;
    const waiting = [...asks.entries()].sort(([a], [b]) => a - b);
    if (waiting.length === 0) return;
    requestAll(waiting.map(([, ask]) => ask.body)).then(
      (tickets) => {
        waiting.forEach(([, ask], position) => {
          const ticket = tickets[position];
          if (ticket === undefined) {
            ask.reject(new Error("The upload links came back short"));
          } else ask.resolve(ticket);
        });
      },
      (error: unknown) => {
        for (const [, ask] of waiting) ask.reject(error);
      },
    );
  };

  return {
    mint: (index, body, signal) => {
      if (sent || asks.has(index) || dropped.has(index)) {
        return Promise.reject(
          new Error(`File ${index} has already asked for its upload link`),
        );
      }
      const ticket = new Promise<Ticket>((resolve, reject) => {
        asks.set(index, { body, resolve, reject });
      });
      flush();
      return abortable(ticket, signal);
    },
    drop: (index) => {
      if (sent || asks.has(index) || dropped.has(index)) return;
      dropped.add(index);
      flush();
    },
  };
}

/**
 * `promise`, or the abort's reason as soon as `signal` aborts: a removed
 * file stops waiting for what it asked for, which still settles unheard.
 */
export function abortable<T>(
  promise: Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    promise.catch(() => undefined);
    return Promise.reject(signal.reason);
  }
  return new Promise<T>((resolve, reject) => {
    const stop = () => {
      promise.catch(() => undefined);
      reject(signal.reason);
    };
    signal.addEventListener("abort", stop, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", stop);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", stop);
        reject(error);
      },
    );
  });
}
