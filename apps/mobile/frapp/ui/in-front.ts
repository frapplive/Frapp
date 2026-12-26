import {
  createContext,
  useCallback,
  useContext,
  useState,
  useSyncExternalStore,
} from "react";
import {
  NavigationContainerRefContext,
  NavigationContext,
} from "expo-router/react-navigation";

/**
 * True inside a layer whose page another one covers (`layer.tsx`): a layer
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

type NavState = {
  index?: number;
  routes: readonly { key?: string; state?: NavState }[];
};

/** The routes in front, the outermost navigator's first. */
function frontKeys(state: NavState | undefined): string[] {
  const route = state?.routes[state.index ?? state.routes.length - 1];
  if (!route) return [];
  return [...(route.key ? [route.key] : []), ...frontKeys(route.state)];
}

function holds(state: NavState | undefined, key: string): boolean {
  return Boolean(
    state?.routes.some((route) => route.key === key || holds(route.state, key)),
  );
}

/**
 * Where the page that was in front when this view came up is now: still in
 * front, covered by another, or gone (swapped for another, or gone back
 * from). For what is drawn above every page, such as a member's card, whose
 * own `useInFront` never changes. "front" outside a navigator.
 */
export function usePagePlace(): "front" | "covered" | "gone" {
  const container = useContext(NavigationContainerRefContext);
  const inFront = useInFront();
  const [page, setPage] = useState<string>();
  const subscribe = useCallback(
    (listener: () => void) =>
      container?.addListener("state", listener) ?? (() => {}),
    [container],
  );
  const read = () => container?.getRootState() as NavState | undefined;
  const front = useSyncExternalStore(subscribe, () => frontKeys(read()).at(-1));
  // What a screen opens while another covers it belongs to that screen, so
  // the page is only known once it is back in front.
  if (page === undefined && inFront && front !== undefined) setPage(front);
  return useSyncExternalStore(subscribe, () => {
    const state = read();
    if (page === undefined || !state) return "front";
    if (frontKeys(state).includes(page)) return "front";
    return holds(state, page) ? "covered" : "gone";
  });
}

/**
 * Where something drawn over a page stands (`layer.tsx`, `bar-grown.tsx`):
 * `page` is where the page it came up over is now, and `away` is true while
 * another covers that page, when it is neither drawn nor pressed. One that
 * `stays` is over every page.
 */
export function useOverPage(stays = false) {
  const place = usePagePlace();
  const page = stays ? "front" : place;
  return { page, away: !useInFront() || page !== "front" };
}
