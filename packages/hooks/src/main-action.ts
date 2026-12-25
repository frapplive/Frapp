"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";

/**
 * A page has one white button. While the page is empty that is the one under
 * its picture (`EmptyPlace`), so the header's steps aside, and comes back with
 * the first item (#9088). `MainActionPlace` wraps the page and its header
 * (web's `Pane`, the phone's `Screen`), the picture takes the place, and the
 * header reads it.
 */
const Taken = createContext(false);
const Take = createContext<(() => () => void) | null>(null);

export function MainActionPlace({ children }: { children: ReactNode }) {
  const [holders, setHolders] = useState(0);
  const take = useCallback(() => {
    setHolders((count) => count + 1);
    return () => setHolders((count) => count - 1);
  }, []);
  return createElement(
    Taken.Provider,
    { value: holders > 0 },
    createElement(Take.Provider, { value: take }, children),
  );
}

/** Whether the page's content is drawing the main action, so its header doesn't. */
export function useMainActionTaken(): boolean {
  return useContext(Taken);
}

/** Take the page's main action while `on`, before the header is painted. */
export function useTakeMainAction(on: boolean) {
  const take = useContext(Take);
  useLayoutEffect(() => (on && take ? take() : undefined), [on, take]);
}
