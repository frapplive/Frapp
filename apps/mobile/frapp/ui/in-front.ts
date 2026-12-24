import {
  createContext,
  useCallback,
  useContext,
  useSyncExternalStore,
} from "react";
import { NavigationContext } from "expo-router/react-navigation";

/**
 * True inside a layer whose screen another one covers (`layer.tsx`): a layer
 * is drawn outside the screen that opened it, so it can't ask the navigator.
 */
export const BehindPage = createContext(false);

/**
 * Whether the screen around this view is the one in front, as
 * `useIsFocused` says, but true off any screen (a view outside a navigator,
 * or a spec), where `useIsFocused` would throw.
 */
export function useInFront(): boolean {
  const behind = useContext(BehindPage);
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
  const focused = useSyncExternalStore(
    subscribe,
    () => navigation?.isFocused() ?? true,
  );
  return focused && !behind;
}
