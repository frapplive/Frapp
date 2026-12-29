import { onlineManager } from "@tanstack/react-query";
import { timing } from "@repo/theme/tokens";

/**
 * Reading a PDF a piece at a time, for both apps (#9236, #9393): how often a
 * piece that won't come is asked for again, and from which link. How one is
 * read is each app's own: the phone downloads it to disk, web fetches it.
 */

/** The first piece. A file this size or smaller comes in one trip. */
export const FIRST_BYTES = 512 * 1024;

/** How often a piece is asked for before a file with nothing drawn has failed. */
const TRIES = 2;
/**
 * How often one of a file being read is, with a connection, before it is said
 * to be stuck: some fifteen seconds. A short drop isn't one.
 */
const STUCK_TRIES = 5;
/** How long a fresh link is waited for before the one in hand is tried again. */
const FRESH_LINK_WITHIN_MS = 4_000;

export interface PieceTriesOptions {
  url: string;
  /** Aborted when the reader leaves: what is on its way stops. */
  signal: AbortSignal;
  /**
   * Whether the reader has pages to look at. Until then a piece that won't
   * come is soon a failure to say. After, it is tried for as long as the file
   * is open, because a failure would take away what they are reading.
   */
  showing: () => boolean;
  /** A newly signed link, for when the server refuses this one: it works for an hour. */
  freshUrl?: () => Promise<string | null>;
  /** Told when a piece of a file being read has failed `STUCK_TRIES` times. */
  stuck?: () => void;
  wait?: (ms: number) => Promise<void>;
}

/**
 * Asks for a piece until it comes. `once` asks one time, from the link it is
 * given: null is a piece that didn't come, and `refused` says the server won't
 * give the file for that link any more. Null in the end is a piece given up on.
 */
export function pieceTries(
  {
    url,
    signal,
    showing,
    freshUrl,
    stuck,
    wait = waitOrReconnect,
  }: PieceTriesOptions,
  /** Runs each ask, for an app that lets only so many out at once. */
  turn: <Piece>(ask: () => Promise<Piece>) => Promise<Piece> = (ask) => ask(),
): <Piece>(
  once: (link: string, refused: () => void) => Promise<Piece | null>,
) => Promise<Piece | null> {
  let link = url;
  /** The server won't give the file for `link` any more. */
  let refused = false;
  let renewing: Promise<void> | null = null;

  /**
   * One fresh link for every piece that waits on it, taken whenever it comes:
   * asking again would only start the wait over.
   */
  const renew = (mint: () => Promise<string | null>) =>
    (renewing ??= mint()
      .then(
        (fresh) => {
          if (!fresh) return;
          link = fresh;
          refused = false;
        },
        () => undefined,
      )
      .finally(() => {
        renewing = null;
      }));

  return async (once) => {
    let connected = 0;
    for (let tries = 1; ; tries += 1) {
      const piece = await turn(() => {
        const asked = link;
        return once(asked, () => {
          if (asked === link) refused = true;
        });
      });
      if (piece !== null || signal.aborted) return piece;
      if (tries >= TRIES && !showing()) return null;
      if (onlineManager.isOnline()) {
        connected += 1;
        if (connected === STUCK_TRIES) stuck?.();
      }
      await wait(Math.min(1_000 * 2 ** (tries - 1), timing.filePieceRetry));
      if (signal.aborted) return null;
      if (!refused || !freshUrl) continue;
      // Not waited for without end: with the connection gone it never comes.
      await Promise.race([renew(freshUrl), wait(FRESH_LINK_WITHIN_MS)]);
    }
  };
}

/** Waits `ms`, or less when the connection comes back first. */
function waitOrReconnect(ms: number): Promise<void> {
  return new Promise((done) => {
    const over = () => {
      clearTimeout(timer);
      stop();
      done();
    };
    const timer = setTimeout(over, ms);
    const stop = onlineManager.subscribe((online) => {
      if (online) over();
    });
  });
}
