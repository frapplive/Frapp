import { useEffect } from "react";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { standAsideForLanding } from "@/lib/chat/last-channel";
import { HOME_PATH, isTabPath } from "./places";

/** The slice of expo-router's router `landInApp` calls. */
type LandingRouter = Pick<ReturnType<typeof useRouter>, "replace">;

/** Chat home's param naming the page a landing goes on to (`landInApp`). */
export const LANDING_THEN_PARAM = "then";

/** Chat home, carrying the page to open over it once it is up. */
export function landingThenPath(path: string): string {
  return `${HOME_PATH}?${LANDING_THEN_PARAM}=${encodeURIComponent(path)}`;
}

/** Only a page of this app: one slash, never a scheme or another host. */
function isAppPath(path: string): boolean {
  return path.startsWith("/") && !path.startsWith("//");
}

/**
 * Into the app from outside its stack (joining, founding, Welcome back, a
 * check-in link kept across sign-in), at `path`, with the tabs under the
 * page so Back returns to them rather than out of Frapp.
 *
 * Chat home goes in first, carrying the page; the Chat tab pushes it once it
 * is up (`useLandingThen`). The app's gate holds its whole stack until it
 * decides, so a page pushed or anchored from out here lands before that
 * stack exists: on the emulator the stack came up as the page alone, with no
 * tabs under it, both for a replace then a push and for one replace with
 * `withAnchor` (#8168). A tab's own path is gone to straight, and no path is
 * Chat home.
 */
export function landInApp(router: LandingRouter, path?: string | null): void {
  if (!path) router.replace(HOME_PATH);
  else if (isTabPath(path)) router.replace(path);
  else router.replace(landingThenPath(path));
}

/**
 * The Chat tab's half of `landInApp`: once it is in front, the page its
 * landing carried is pushed over it, and the param is dropped so a return to
 * Chat doesn't open it again. The launch jump to the last channel stands
 * aside for it.
 */
export function useLandingThen(push: (path: string) => void): void {
  const params = useLocalSearchParams<{ [LANDING_THEN_PARAM]?: string }>();
  const router = useRouter();
  const focused = useIsFocused();
  const then = params[LANDING_THEN_PARAM];
  const page = typeof then === "string" && isAppPath(then) ? then : null;
  useEffect(() => {
    if (!then || !focused) return;
    // While the tab is in front, the router's params are the tab's own.
    router.setParams({ [LANDING_THEN_PARAM]: undefined });
    if (!page) return;
    standAsideForLanding();
    push(page);
  }, [then, page, focused, router, push]);
}
