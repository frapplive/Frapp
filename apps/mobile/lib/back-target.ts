import { useContext, useEffect } from "react";
import {
  NavigationContext,
  NavigationRouteContext,
} from "expo-router/react-navigation";
import { HOME_TAB } from "@/frapp/shell/places";

/**
 * Going back through the stack (`spec/ui/mobile/navigation.md` § Going back).
 *
 * Every screen outside the tabs is pushed onto the stack in
 * `app/(app)/_layout.tsx`, over the tabs. The platform's own back (the edge
 * swipe on iOS, the back button or back gesture on Android) pops it to
 * whatever is under it, so a drawn way back pops it too. One that went
 * somewhere else than the swipe would be two answers to one question.
 */

/** The group in `app/(app)/` that holds the tab navigator. */
const TABS_ROUTE = "(tabs)";

/** The slice of React Navigation's state this reads. */
export type StackRoute = {
  key: string;
  name: string;
  params?: object;
  state?: { index?: number; routes: readonly { name: string }[] };
};

/**
 * The screen under `key` in `routes`, by its route name, or null when `key`
 * is the bottom of the stack. The tab navigator counts as the tab it shows:
 * its focused route once it has rendered, the `screen` it was opened with, or
 * Chat, the tab the group opens on.
 */
export function screenBelowName(
  routes: readonly StackRoute[],
  key: string,
): string | null {
  const index = routes.findIndex((route) => route.key === key);
  if (index <= 0) return null;
  const below = routes[index - 1]!;
  if (below.name !== TABS_ROUTE) return below.name;
  const nested = below.state;
  if (nested && nested.routes.length > 0) {
    return nested.routes[nested.index ?? nested.routes.length - 1]!.name;
  }
  const screen = (below.params as { screen?: unknown } | undefined)?.screen;
  return typeof screen === "string" ? screen : HOME_TAB;
}

/**
 * The stack this renders in and its own place there, or null where there is
 * none: a tab's own screen, whose navigator is the tabs and whose "back" is a
 * tab switch, a sheet's portal, a spec with no navigator.
 */
export function useStackRoutes(): {
  routes: readonly StackRoute[];
  key: string;
} | null {
  const navigation = useContext(NavigationContext);
  const route = useContext(NavigationRouteContext);
  if (!navigation || !route) return null;
  const state = navigation.getState() as
    { type?: string; routes: readonly StackRoute[] } | undefined;
  if (!state || state.type !== "stack") return null;
  return { routes: state.routes, key: route.key };
}

/**
 * While `hold` is true, the iOS edge swipe can't pop this screen. For a screen
 * whose own content would be lost to the swipe:
 *
 * - An in-tree overlay that covers the screen and takes its own drags (s05's
 *   photo viewer, which pans a zoomed photo): a swipe that started a pan and
 *   popped the thread instead would close the conversation under the
 *   member's finger.
 * - A step inside one route that the swipe can't step back through
 *   (the steps of finding or starting a chapter): the swipe would pop the
 *   whole flow and drop what was entered, where the drawn ‹ and Android's
 *   back step back one step.
 *
 * Android's back is the screen's own there (`useAndroidBack` in
 * `@repo/ui/phone/android-back`). Held on this screen's navigator and every one it is
 * nested in, since the swipe that pops a flow pushed as a group (`(auth)`
 * over the app) belongs to the outer stack. Released when `hold` turns false
 * or the caller unmounts. A no-op outside a navigator.
 */
export function useHoldSwipeBack(hold: boolean): void {
  const navigation = useContext(NavigationContext);
  useEffect(() => {
    if (!navigation || !hold) return;
    const held: { setOptions: (options: object) => void }[] = [];
    for (
      let at: typeof navigation | undefined = navigation;
      at;
      at = at.getParent?.()
    ) {
      at.setOptions({ gestureEnabled: false });
      held.push(at);
    }
    return () => {
      for (const at of held) at.setOptions({ gestureEnabled: true });
    };
  }, [navigation, hold]);
}
