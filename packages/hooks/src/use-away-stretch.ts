import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { awayFrom, type AwayLine } from "./away-updates";

/** How often an open app records that the member is still here. */
export const AWAY_HEARTBEAT_MS = 5 * 60 * 1000;

/** What the summary of one time away has come to. */
export type AwaySummaryState =
  /** Whether to ask for one isn't decided yet. */
  | { state: "undecided" }
  | { state: "asking" }
  /** None was asked for, or none came: the card shows last messages. */
  | { state: "none" }
  | {
      state: "lines";
      lines: readonly AwayLine[];
      /** What a report names, and the sealed text it may carry. */
      summaryId: string | null;
      receipt: string | null;
    };

/** One stretch of "While you were away", for one member in one chapter. */
export interface AwayStretch {
  /** The member and chapter it belongs to. */
  key: string;
  /** When the member was last here. */
  since: number;
  /** When they came back, which also names the stretch. */
  at: number;
  /** The channels the card opened with; null until its first rows land. */
  ids: ReadonlySet<string> | null;
  summary: AwaySummaryState;
  /** Lines opened or read already, which never return. */
  gone: ReadonlySet<string>;
  reported: boolean;
}

/** How an app keeps the last visit and knows it is on screen. */
export interface AwayHost {
  read: (key: string) => Promise<string | null>;
  /** Best effort: a failed write leaves the card for a later visit. */
  write: (key: string, value: string) => void;
  /** The app is in front of the member now. */
  isShowing: () => boolean;
  onShowingChange: (listener: (showing: boolean) => void) => () => void;
}

export interface AwayStretchHold {
  stretch: AwayStretch | null;
  /** Changes the stretch named, unless another has replaced it. */
  change: (at: number, to: (stretch: AwayStretch) => AwayStretch) => void;
  /** Ends it: closed, or everything in it is read. */
  end: (at: number) => void;
  /** True the first time it is asked for a stretch, then never again. */
  claimSummary: (at: number) => boolean;
}

/**
 * When "While you were away" has a stretch to show (#5464, #8298).
 *
 * The member's last time here is kept on the device, per member and chapter.
 * It is read when the app comes into view: when `watching` starts, and when
 * the app returns to the front while watching (on a phone that is the usual
 * way back after a night away, and nothing is focused anew). While it shows,
 * the time is written again every few minutes and on leaving, so an app that
 * is killed in the background doesn't leave an old time behind. Each of
 * those writes reads first: a laptop that slept with the app in front wakes
 * into one, and has been away.
 *
 * A stretch belongs to one chapter, and shows only there. It ends on
 * the card's close mark or once what it lists is read, and nothing restarts
 * it until the member has been away again.
 *
 * Hold this where it outlives the card, so a card that is drawn again (web's
 * narrow window) goes on from where it was and never asks twice.
 */
export function useAwayStretch(input: {
  viewerId: string | null;
  chapterId: string | null;
  watching: boolean;
  host: AwayHost;
}): AwayStretchHold {
  const { viewerId, chapterId, watching, host } = input;
  const key = viewerId && chapterId ? `${viewerId}.${chapterId}` : null;
  const [held, setHeld] = useState<AwayStretch | null>(null);
  const claimed = useRef<number | null>(null);

  useEffect(() => {
    if (!watching || !key) return;
    const visitKey = `frapp.chat.lastVisit.${key}`;
    const leave = () => host.write(visitKey, String(Date.now()));
    const check = () => {
      void host.read(visitKey).then((raw) => {
        const now = Date.now();
        const since = awayFrom(raw === null ? null : Number(raw), now);
        if (since !== null) {
          setHeld((current) =>
            // Two checks that read the same visit found one stretch.
            current?.key === key && current.since === since
              ? current
              : {
                  key,
                  since,
                  at: now,
                  ids: null,
                  summary: { state: "undecided" },
                  gone: new Set(),
                  reported: false,
                },
          );
        }
        host.write(visitKey, String(now));
      });
    };
    if (host.isShowing()) check();
    const heartbeat = setInterval(() => {
      if (host.isShowing()) check();
    }, AWAY_HEARTBEAT_MS);
    const stop = host.onShowingChange((showing) =>
      showing ? check() : leave(),
    );
    return () => {
      clearInterval(heartbeat);
      stop();
      // Out of view already, the time it left the front stands.
      if (host.isShowing()) leave();
    };
  }, [watching, key, host]);

  const change = useCallback<AwayStretchHold["change"]>(
    (at, to) =>
      setHeld((current) => (current?.at === at ? to(current) : current)),
    [],
  );
  const end = useCallback<AwayStretchHold["end"]>(
    (at) => setHeld((current) => (current?.at === at ? null : current)),
    [],
  );
  const claimSummary = useCallback((at: number) => {
    if (claimed.current === at) return false;
    claimed.current = at;
    return true;
  }, []);

  // Another member's or chapter's stretch isn't this one's.
  const stretch = held && held.key === key ? held : null;
  return useMemo(
    () => ({ stretch, change, end, claimSummary }),
    [stretch, change, end, claimSummary],
  );
}
