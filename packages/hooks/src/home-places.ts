"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  HOME_PARTS,
  useKeptShell,
  type HomeHeights,
  type HomePart,
} from "./kept-shell";

export type { HomeHeights, HomePart };

/**
 * The places of the sections over the channel list, on both apps: Setup, Now
 * or Up next, and Needs you. Each answers in its own time, and one that
 * landed used to push the channels down under a member's pointer. So a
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
  /** A section's reads are no longer out: they are in, or one failed. */
  landed: (part: HomePart) => void;
}

/** The longest a first visit's channels wait for the sections over them. */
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
  const [out, setOut] = useState<readonly HomePart[]>(HOME_PARTS);
  const landed = useCallback((part: HomePart) => {
    setOut((parts) =>
      parts.includes(part) ? parts.filter((other) => other !== part) : parts,
    );
  }, []);
  const waiting = out.length > 0 && Object.keys(places.held).length === 0;
  useEffect(() => {
    if (!waiting || !mounted) return;
    const wait = setTimeout(() => setOut([]), FIRST_VISIT_WAIT_MS);
    return () => clearTimeout(wait);
  }, [waiting, mounted]);
  return useMemo(
    () => ({ ...places, waiting, landed }),
    [places, waiting, landed],
  );
}

/** One section's place: the height to hold, and where it says its own. */
export function useHomePlaces(): HomePlaces {
  return useContext(HomePlacesContext);
}
