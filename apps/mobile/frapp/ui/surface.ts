import { createContext, useContext } from "react";

/**
 * Whether what is drawn stands on a raised surface: a sheet, a dialog or a
 * card in chat. Those are close in tone to `held`, so what is held on one
 * (a segment) takes a stronger fill there to be seen. A group in it is a
 * pane again.
 */
export const OnRaised = createContext(false);

export function useOnRaised(): boolean {
  return useContext(OnRaised);
}
