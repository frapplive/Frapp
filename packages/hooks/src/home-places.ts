"use client";

import { createContext, useContext, useMemo } from "react";
import { useKeptShell, type HomeHeights, type HomePart } from "./kept-shell";

export type { HomeHeights, HomePart };

/**
 * The places of the sections over the channel list, on both apps: Setup, Now
 * or Up next, Needs you, and Frapp Intelligence's threads (the phone's;
 * #8548). Each answers in its own time, and one that landed used to push the
 * channels down under a member's pointer. So a device remembers how tall
 * each was last time, and holds that height while the section's reads are
 * out.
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
