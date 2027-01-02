"use client";

import { createContext, useContext } from "react";
import { LinkButton } from "@repo/ui/web/link-button";

/** An arrow: what it is named for, and where it goes. */
export type WayBack = { to: string; onBack: () => void };

/**
 * The page of the window that the level shown was opened from, where that is
 * another page than the one it is in: a role, from a line of Logs.
 */
export const OpenedFromContext = createContext<WayBack | null>(null);

/**
 * Takes the arrow of the level that is open: the window then draws none of its
 * own, which beside this one would be a second arrow to another place.
 */
export const LevelArrowContext = createContext<
  ((arrow: HTMLButtonElement | null) => void) | undefined
>(undefined);

/**
 * Takes what stands in for a level while its code is on its way: the window
 * draws no arrow of its own then either, since the level's is coming.
 */
export const LevelComingContext = createContext<
  ((waiting: HTMLElement | null) => void) | undefined
>(undefined);

/**
 * The arrow of a page opened inside one of Settings' pages: back to where it
 * was opened from, else up one, to `to`.
 */
export function LevelBack({
  to,
  onBack,
  track,
}: WayBack & {
  /** What a press is recorded under, where the label is built at runtime. */
  track?: string;
}) {
  const back = useContext(OpenedFromContext) ?? { to, onBack };
  return (
    <LinkButton
      ref={useContext(LevelArrowContext)}
      label={back.to}
      symbol="back"
      track={track}
      onClick={back.onBack}
    />
  );
}
