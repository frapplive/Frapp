"use client";

import { createContext, useContext } from "react";

/**
 * Whether the pane header a control sits in has folded to its narrow form
 * (the pane beside chat). The header sets it; the controls in it that fold
 * (the Filter button, a view switch of three or more views) read it.
 */
export const PaneHeaderNarrowContext = createContext(false);

export function usePaneHeaderNarrow(): boolean {
  return useContext(PaneHeaderNarrowContext);
}
