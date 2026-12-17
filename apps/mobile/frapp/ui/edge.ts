import { createContext, useContext } from "react";

/**
 * Whether what is drawn already stands at the screen's inset, because the
 * box around it put it there: a sheet's body does (#8192). A group, a
 * section heading and an error card add the 14 pt inset themselves on a
 * screen, and add nothing inside such a box, so every line in a sheet
 * starts at the sheet's one edge whatever it is (`frapp-ui.md` § Edges and
 * heights).
 */
export const EdgeTaken = createContext(false);

/** The inset a group, a heading or a card adds: none where it is taken. */
export function useOwnInset(inset: number): number {
  return useContext(EdgeTaken) ? 0 : inset;
}
