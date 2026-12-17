import type { useRouter } from "expo-router";
import { HOME_PATH, isTabPath } from "./places";

/** The slice of expo-router's router `landInApp` calls. */
type LandingRouter = Pick<ReturnType<typeof useRouter>, "replace" | "push">;

/**
 * Into the app from outside its stack (joining, founding, Welcome back), at
 * `path`. Chat home goes in first, so the tabs are under the page and Back
 * returns to them rather than out of Frapp; the page is then pushed over
 * them, in the same tick (expo-router queues the two). A tab's own path is
 * gone to straight, and no path is Chat home.
 */
export function landInApp(router: LandingRouter, path?: string | null): void {
  if (path && isTabPath(path)) {
    router.replace(path);
    return;
  }
  router.replace(HOME_PATH);
  if (path) router.push(path);
}
