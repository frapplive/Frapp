"use client";

import { createContext, useContext, useEffect, useMemo } from "react";
import { useKeptShell, type HomeHeights, type HomePart } from "./kept-shell";

export type { HomeHeights, HomePart };

/**
 * The places of the sections over the channel list, on both apps: Setup, Now
 * or Up next, Needs you, and Frapp Intelligence with its threads. Each answers in its own time, and one that
 * landed used to push the channels down under a member's pointer. So a
 * device remembers how tall each was last time, and holds that height while
 * the section's reads are out.
 *
 * While you were away isn't one: it comes with the member's return, never
 * with the page.
 */
export interface HomePlaces {
  /** As this device last kept them; nothing for a first visit. */
  held: HomeHeights;
  /** A section's height, once its reads are in. */
  settled: (part: HomePart, height: number) => void;
}

const NO_PLACES: HomePlaces = { held: {}, settled: () => {} };

const HomePlacesContext = createContext<HomePlaces>(NO_PLACES);
export const HomePlacesProvider = HomePlacesContext.Provider;

/** The places over one set of kept heights, saying each change once. */
function placesOver(
  held: HomeHeights,
  keep: (heights: HomeHeights) => void,
): HomePlaces {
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

/** The places, for `HomePlacesProvider`. `keep` is the app's own storage. */
export function useKeptHomePlaces(
  keep: (heights: HomeHeights) => void,
): HomePlaces {
  const kept = useKeptShell()?.home;
  return useMemo(() => placesOver(kept ?? {}, keep), [kept, keep]);
}

/** One section's place: the height to hold, and where it says its own. */
export function useHomePlaces(): HomePlaces {
  return useContext(HomePlacesContext);
}

/**
 * Whether a section only some members have takes a place: once they are known
 * to have it, and before that where it stood last time. A member known not to
 * have it is kept as such, so their next visit holds nothing for it.
 */
export function useTakesHomePlace(
  part: HomePart,
  has: "yes" | "no" | "unknown",
): boolean {
  const { held, settled } = useHomePlaces();
  useEffect(() => {
    if (has === "no") settled(part, 0);
  }, [has, part, settled]);
  return has === "yes" || (has === "unknown" && !!held[part]);
}
