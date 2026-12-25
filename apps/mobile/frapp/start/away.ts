import { createContext, useContext } from "react";

export type Away = {
  /**
   * The words are put away while the house stays: signed in, and the app is
   * still finding out where this account goes (`start-layout.tsx`).
   */
  words: boolean;
  /**
   * The door is opening onto the app, for a member signing back in: called
   * once you are through it. Null while nobody is on the way in.
   */
  through: (() => void) | null;
};

const AwayContext = createContext<Away>({ words: false, through: null });

export const AwayProvider = AwayContext.Provider;

export function useAway(): Away {
  return useContext(AwayContext);
}
