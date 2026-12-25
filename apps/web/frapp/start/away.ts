"use client";

import { createContext, useContext } from "react";

/**
 * Signed in, and on the way somewhere else: the words are put away and the
 * house stays. `through` once that is the app, whose door opens as it loads.
 */
export type Away = "no" | "leaving" | "through";

const AwayContext = createContext<Away>("no");

export const AwayProvider = AwayContext.Provider;

export function useAway(): Away {
  return useContext(AwayContext);
}
