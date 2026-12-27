import { createContext, useContext } from "react";

/**
 * Why nothing under here can be changed ("Read only" on a chat only chapter's
 * settings page, #8877), or `null`. Every control that can be `locked` reads
 * it, so a page that locks whole says so once.
 */
const LockedHereContext = createContext<string | null>(null);
export const LockedHere = LockedHereContext.Provider;

/** Why, or `true` for the plain reason. */
export type Lock = string | boolean | null;

/** The page's lock, or else the control's own. */
export const useLock = (locked?: Lock): Lock =>
  useContext(LockedHereContext) ?? locked ?? null;

/** A page that locks whole says so in a row of its own, and nowhere else. */
export const usePageLocked = () => useContext(LockedHereContext) !== null;
