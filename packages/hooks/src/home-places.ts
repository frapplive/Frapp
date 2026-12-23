"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import type { onFirstTry } from "./first-try";
import {
  HOME_PARTS,
  useKeptShell,
  type HomeHeights,
  type HomePart,
} from "./kept-shell";

export type { HomeHeights, HomePart };

/**
 * The places of the sections over the channel list, on both apps: Setup, Now
 * or Up next, Needs you, and Frapp Intelligence with its latest threads. Each
 * answers in its own time, and one that landed used to push the channels down
 * under a member's pointer. So a
 * device remembers how tall each was last time, and holds that height while
 * the section's reads are out. A device that remembers none, on a first
 * visit, draws the sections and the channels together instead.
 *
 * While you were away isn't one: it comes with the member's return, never
 * with the page.
 */
export interface HomePlaces {
  /** As this device last kept them; nothing for a first visit. */
  held: HomeHeights;
  /** A section's height, once its reads are in. */
  settled: (part: HomePart, height: number) => void;
  /**
   * A first visit whose sections are still coming: they and the channels
   * wait for each other, behind the channel list's own bars.
   */
  waiting: boolean;
  /** A section's reads, or the channels', are no longer out: in, or one failed. */
  landed: (part: LandingPart) => void;
}

/** What a first visit draws together: the sections, and the channels under them. */
export type LandingPart = HomePart | "channels";
const LANDING_PARTS: readonly LandingPart[] = [...HOME_PARTS, "channels"];

/**
 * The longest a first visit's channels wait for the sections over them. The
 * sections wait for the channels as long as their first read is out: over the
 * list's bars, they would push those down.
 */
export const FIRST_VISIT_WAIT_MS = 1_000;

const NO_PLACES: HomePlaces = {
  held: {},
  settled: () => {},
  waiting: false,
  landed: () => {},
};

const HomePlacesContext = createContext<HomePlaces>(NO_PLACES);
export const HomePlacesProvider = HomePlacesContext.Provider;

/** The places over one set of kept heights, saying each change once. */
function placesOver(
  held: HomeHeights,
  keep: (heights: HomeHeights) => void,
): Pick<HomePlaces, "held" | "settled"> {
  let latest = held;
  return {
    held,
    settled: (part, height) => {
      if (latest[part] === height) return;
      latest = { ...latest, [part]: height };
      keep(latest);
    },
  };
}

/**
 * The places, for `HomePlacesProvider`. `keep` is the app's own storage.
 * `mounted` is false while the sections aren't on screen yet, so their reads
 * aren't out and the wait for them hasn't begun.
 */
export function useKeptHomePlaces(
  keep: (heights: HomeHeights) => void,
  { mounted = true }: { mounted?: boolean } = {},
): HomePlaces {
  const kept = useKeptShell()?.home;
  const places = useMemo(() => placesOver(kept ?? {}, keep), [kept, keep]);
  const [out, setOut] = useState<readonly LandingPart[]>(LANDING_PARTS);
  const landed = useCallback((part: LandingPart) => {
    setOut((parts) =>
      parts.includes(part) ? parts.filter((other) => other !== part) : parts,
    );
  }, []);
  const waiting = out.length > 0 && Object.keys(places.held).length === 0;
  useEffect(() => {
    if (!waiting || !mounted) return;
    const wait = setTimeout(
      () => setOut((parts) => parts.filter((part) => part === "channels")),
      FIRST_VISIT_WAIT_MS,
    );
    return () => clearTimeout(wait);
  }, [waiting, mounted]);
  return useMemo(
    () => ({ ...places, waiting, landed }),
    [places, waiting, landed],
  );
}

/**
 * Says the channels landed: their read answered with nothing else the list
 * waits for (`arranging`), or it failed once or the device is offline. One
 * not asked yet, before the chapter is known, is still coming.
 */
export function useChannelsLand(
  landed: HomePlaces["landed"],
  read: Parameters<typeof onFirstTry>[0],
  arranging: boolean,
): void {
  const coming =
    read.data === undefined
      ? read.failureCount === 0 &&
        !read.errorUpdateCount &&
        read.fetchStatus !== "paused"
      : arranging;
  // Before paint, so a list opened again never flashes its bars.
  useLayoutEffect(() => {
    if (!coming) landed("channels");
  }, [coming, landed]);
}

/** One section's place: the height to hold, and where it says its own. */
export function useHomePlaces(): HomePlaces {
  return useContext(HomePlacesContext);
}

/**
 * Whether a section only some members have takes a place: once they are known
 * to have it, and before that where it stood last time. A member known not to
 * have it is waited for no longer, and their next visit holds nothing for it.
 */
export function useTakesHomePlace(
  part: HomePart,
  has: "yes" | "no" | "unknown",
): boolean {
  const { held, settled, waiting, landed } = useHomePlaces();
  // Before paint, as `HomePlace` says it.
  useLayoutEffect(() => {
    if (has !== "no") return;
    landed(part);
    if (!waiting) settled(part, 0);
  }, [has, part, waiting, landed, settled]);
  return has === "yes" || (has === "unknown" && !!held[part]);
}
