import type { useRouter } from "expo-router";
import { HOME_PATH, isTabPath } from "./places";

/** The slice of expo-router's router `landInApp` calls. */
type LandingRouter = Pick<ReturnType<typeof useRouter>, "replace">;

/** Builds the app's stack with its anchor, the tabs, under the page. */
const OVER_THE_TABS = { withAnchor: true } as const;

/**
 * Into the app from outside its stack (joining, founding, Welcome back), at
 * `path`, with the tabs under the page so Back returns to them rather than
 * out of Frapp. One replace does it: `withAnchor` loads the `(app)` layout's
 * anchor (`unstable_settings`) beneath the page. A replace to Chat home
 * then a push of the page left it without its "Back to Channels" on the
 * emulator (#8170's first run), so it isn't used. A tab's own path is gone
 * to straight, and no path is Chat home.
 */
export function landInApp(router: LandingRouter, path?: string | null): void {
  if (!path) router.replace(HOME_PATH);
  else if (isTabPath(path)) router.replace(path);
  else router.replace(path, OVER_THE_TABS);
}
