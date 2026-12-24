import { useEffect, useRef } from "react";
import {
  useIsFocused,
  useLocalSearchParams,
  useNavigation,
  type useRouter,
} from "expo-router";
import {
  launchFromSignIn,
  standAsideForLanding,
} from "@/lib/chat/last-channel";
import { HOME_PATH, isOwnPath, isTabPath } from "./places";

/** The slice of expo-router's router `landInApp` calls. */
type LandingRouter = Pick<ReturnType<typeof useRouter>, "replace">;

/** Chat home's param naming the page a landing goes on to (`landInApp`). */
export const LANDING_THEN_PARAM = "then";

/** Chat home, carrying the page to open over it once it is up. */
export function landingThenPath(path: string): string {
  return `${HOME_PATH}?${LANDING_THEN_PARAM}=${encodeURIComponent(path)}`;
}

/** The one address that lands on `path` with the tabs under it (`landInApp`). */
export function landingPath(path?: string | null): string {
  if (!path) return HOME_PATH;
  return isTabPath(path) ? path : landingThenPath(path);
}

/**
 * Into the app from outside its stack (joining, founding, a link kept across
 * sign-in), at `path`, with the tabs under the page so Back returns to them
 * rather than out of Frapp.
 *
 * Chat home goes in first, carrying the page; the Chat tab pushes it once it
 * is up (`useLandingThen`). The app's gate holds its whole stack until it
 * decides, so a page pushed or anchored from out here lands before that
 * stack exists: on the emulator the stack came up as the page alone, with no
 * tabs under it, both for a replace then a push and for one replace with
 * `withAnchor` (#8168). A tab's own path is gone to straight. With no path the
 * app opens as it does on signing in, on the channel the chapter lands in.
 */
export function landInApp(router: LandingRouter, path?: string | null): void {
  if (!path) launchFromSignIn();
  router.replace(landingPath(path));
}

/**
 * The Chat tab's half of `landInApp`: once it is in front, the page its
 * landing carried is pushed over it, and the param is dropped from the tab's
 * own route so a return to Chat doesn't open it again. The param is dropped
 * through the tab's own navigation, never the global router's, which in the
 * commit the app's stack mounts in reaches the stack's parent, not the tab.
 * A page already opened is not opened again while it is still carried. The
 * launch jump to the last channel stands aside for it.
 */
export function useLandingThen(push: (path: string) => void): void {
  const params = useLocalSearchParams<{ [LANDING_THEN_PARAM]?: string }>();
  const navigation = useNavigation<{
    setParams: (params: Partial<Record<string, string>>) => void;
  }>();
  const focused = useIsFocused();
  const then = params[LANDING_THEN_PARAM];
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!then) {
      opened.current = null;
      return;
    }
    if (!focused || opened.current === then) return;
    opened.current = then;
    navigation.setParams({ [LANDING_THEN_PARAM]: undefined });
    if (!isOwnPath(then)) return;
    standAsideForLanding();
    push(then);
  }, [then, focused, navigation, push]);
}
