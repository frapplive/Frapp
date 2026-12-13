"use client";

import { createContext, useContext } from "react";

/**
 * How far the pane header a control sits in has folded (rulebook § 2,
 * 11-24). The header sets it; the controls in it that fold read it.
 *
 * - `wide`: nothing folds.
 * - `narrow` (the pane beside chat): search and Filter fold to their
 *   symbols, and a switch of three or more views to one picker.
 * - `tight` (a pane beside a side pane in a narrow window, #7670): a switch
 *   of two views folds to the picker too, and the main action drops to its
 *   glyph, so the title keeps its room and no control is cut off.
 */
export type PaneHeaderFold = "wide" | "narrow" | "tight";

export const PaneHeaderFoldContext = createContext<PaneHeaderFold>("wide");

export function usePaneHeaderFold(): PaneHeaderFold {
  return useContext(PaneHeaderFoldContext);
}

/** Whether the header has folded at all: `narrow` or `tight`. */
export function usePaneHeaderNarrow(): boolean {
  return useContext(PaneHeaderFoldContext) !== "wide";
}
