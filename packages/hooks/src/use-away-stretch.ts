import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { carriesOver } from "@repo/chat-core/carry-over";
import { countsAsUnsaved } from "@repo/chat-core/unsaved-work";
import { awayFrom, type AwayLine } from "./away-updates";

/** How often an open app records that the member is still here. */
export const AWAY_HEARTBEAT_MS = 5 * 60 * 1000;

/** What the summary of one time away has come to. */
type AwaySummaryState =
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

/** A stretch as JSON holds it. */
type CarriedStretch = Omit<AwayStretch, "ids" | "gone"> & {
  ids: string[] | null;
  gone: string[];
};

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
  /** Marks the summary as asked for: true once per stretch, then never. */
  claimSummary: (at: number) => boolean;
}

/**
 * The stretches this run of the app has found, by member and chapter. Kept
 * here and not in a component: switching chapter takes web's shell down, and
 * the card, or a summary still on its way, must be there on coming back. In
 * memory only, so a summary is gone with the app, and another member signing
 * in drops the last one's.
 */
let stretches: ReadonlyMap<string, AwayStretch> = new Map();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function put(key: string, stretch: AwayStretch | null) {
  const next = new Map(stretches);
  if (stretch) next.set(key, stretch);
  else next.delete(key);
  stretches = next;
  listeners.forEach((listener) => listener());
}

const held = () => stretches;

// A summary still being written would be lost, and is asked for only once.
countsAsUnsaved(() =>
  [...stretches.values()].some(({ summary }) => summary.state === "asking"),
);
// The rest goes with the app when it loads a new version by itself.
carriesOver("away-stretches", {
  take: () =>
    [...stretches.values()].map((stretch) => ({
      ...stretch,
      ids: stretch.ids && [...stretch.ids],
      gone: [...stretch.gone],
    })),
  give: (kept) => {
    for (const stretch of kept as CarriedStretch[])
      put(stretch.key, {
        ...stretch,
        ids: stretch.ids && new Set(stretch.ids),
        gone: new Set(stretch.gone),
      });
  },
});

/** Forgets every stretch but this member's; all of them, for a spec. */
export function forgetAwayStretches(exceptViewerId?: string) {
  for (const key of stretches.keys()) {
    if (exceptViewerId === undefined || !key.startsWith(`${exceptViewerId}.`))
      put(key, null);
  }
}

/**
 * When "While you were away" has a stretch to show (#5464, #8298).
 *
 * The member's last time here is kept on the device, per member and chapter.
 * It is read when the app comes into view: when `watching` starts, and when
 * the app returns to the front while watching (on a phone that is the usual
 * way back after a night away, and nothing is focused anew). While it shows,
 * the time is written again every few minutes and on leaving, so an app that
 * is killed in the background doesn't leave an old time behind. Every one of
 * those writes reads first: a laptop that slept with the app in front wakes
 * into one, leaving included, and has been away.
 *
 * A stretch belongs to one chapter, and shows only there. It ends on
 * the card's close mark or once what it lists is read, and nothing restarts
 * it until the member has been away again.
 *
 * Hold this over the whole app, never in one screen: time on another tab is
 * time in Frapp.
 */
export function useAwayStretch(input: {
  viewerId: string | null;
  chapterId: string | null;
  watching: boolean;
  host: AwayHost;
}): AwayStretchHold {
  const { viewerId, chapterId, watching, host } = input;
  const key = viewerId && chapterId ? `${viewerId}.${chapterId}` : null;

  useEffect(() => {
    if (viewerId) forgetAwayStretches(viewerId);
  }, [viewerId]);

  useEffect(() => {
    if (!watching || !key) return;
    const visitKey = `frapp.chat.lastVisit.${key}`;
    const check = () => {
      // Now, not once the read answers: a phone can freeze the app between
      // the two on its way to the background, and thaw it hours later.
      const now = Date.now();
      void host.read(visitKey).then((raw) => {
        const since = awayFrom(raw === null ? null : Number(raw), now);
        // Two checks that read the same visit found one stretch.
        if (since !== null && stretches.get(key)?.since !== since) {
          put(key, {
            key,
            since,
            at: now,
            ids: null,
            summary: { state: "undecided" },
            gone: new Set(),
            reported: false,
          });
        }
        host.write(visitKey, String(now));
      });
    };
    if (host.isShowing()) check();
    const heartbeat = setInterval(() => {
      if (host.isShowing()) check();
    }, AWAY_HEARTBEAT_MS);
    const stop = host.onShowingChange(check);
    return () => {
      clearInterval(heartbeat);
      stop();
      // Out of view already, the time it left the front stands.
      if (host.isShowing()) check();
    };
  }, [watching, key, host]);

  const change = useCallback<AwayStretchHold["change"]>(
    (at, to) => {
      const current = key ? stretches.get(key) : undefined;
      if (key && current?.at === at) put(key, to(current));
    },
    [key],
  );
  const end = useCallback<AwayStretchHold["end"]>(
    (at) => {
      if (key && stretches.get(key)?.at === at) put(key, null);
    },
    [key],
  );
  const claimSummary = useCallback<AwayStretchHold["claimSummary"]>(
    (at) => {
      const current = key ? stretches.get(key) : undefined;
      if (!key || current?.at !== at || current.summary.state !== "undecided")
        return false;
      put(key, { ...current, summary: { state: "asking" } });
      return true;
    },
    [key],
  );

  const all = useSyncExternalStore(subscribe, held, held);
  const stretch = (key ? all.get(key) : undefined) ?? null;
  return useMemo(
    () => ({ stretch, change, end, claimSummary }),
    [stretch, change, end, claimSummary],
  );
}
