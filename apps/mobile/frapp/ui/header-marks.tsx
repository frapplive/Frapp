import { NavigationContext } from "expo-router/react-navigation";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useSyncExternalStore,
} from "react";
import { InLayer } from "./layer";

/**
 * The app's status marks (connection, recording, an update, a vacant
 * presidency), for every header to draw before its menu
 * (`../shell/status-marks.tsx` gives them). `null` while there is nothing
 * to say, so a header with no controls of its own draws none.
 *
 * A context, so this layer draws what the shell hands it without reaching
 * into the shell.
 */
export const HeaderMarks = createContext<ReactNode | null>(null);

/**
 * How many headers are on the screen in front: the shell floats its marks
 * at the top corner only while none is, so a screen with no header (or
 * none yet) still shows them, and one with a header shows them once.
 */
let hosts = 0;
const listeners = new Set<() => void>();
const hostStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  read: () => hosts,
  change(by: number) {
    hosts += by;
    listeners.forEach((listener) => listener());
  },
};

/** Whether a header in front draws the marks: see `hostStore`. */
export function useHeaderHostsMarks(): boolean {
  return useSyncExternalStore(hostStore.subscribe, hostStore.read) > 0;
}

/**
 * Whether the screen around this view is the one in front, as
 * `useIsFocused` says, but true off any screen (a view outside a navigator,
 * or a spec), where `useIsFocused` would throw.
 */
export function useInFront(): boolean {
  const navigation = useContext(NavigationContext);
  const subscribe = useCallback(
    (listener: () => void) => {
      if (!navigation) return () => {};
      const offFocus = navigation.addListener("focus", listener);
      const offBlur = navigation.addListener("blur", listener);
      return () => {
        offFocus();
        offBlur();
      };
    },
    [navigation],
  );
  return useSyncExternalStore(subscribe, () => navigation?.isFocused() ?? true);
}

/**
 * The mark a header draws, and the header's word that it is in front, for
 * as long as it is: a header on a screen behind another (a pushed chat's
 * list) doesn't count and draws none.
 */
export function useHeaderMarks(): ReactNode | null {
  const marks = useContext(HeaderMarks);
  const inFront = useInFront();
  // A header in a layer draws none (`InLayer`), and isn't counted.
  const inLayer = useContext(InLayer);
  const focused = inFront && !inLayer;
  useEffect(() => {
    if (!focused) return;
    hostStore.change(1);
    return () => hostStore.change(-1);
  }, [focused]);
  // Only the header in front draws them, so a screen behind (a tab's
  // list under a pushed chat) runs none of their reads.
  return focused ? marks : null;
}
