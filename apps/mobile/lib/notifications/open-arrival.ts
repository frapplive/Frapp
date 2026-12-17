import type { Arrival } from "@/frapp/flip-map";
import { SHELL_PATHS, isTabPath } from "@/frapp/shell/places";
import { asRoute } from "../href";

/** The slice of expo-router's router `openArrival` calls. */
type ArrivalRouter = {
  push: (href: ReturnType<typeof asRoute>) => void;
  replace: (href: ReturnType<typeof asRoute>) => void;
  dismissTo: (href: ReturnType<typeof asRoute>) => void;
};

/**
 * Opens a tapped push's screen (`arrivalOf` in `frapp/flip-map.ts`) the way
 * the shell opens a path (`useShellNav`): a tab is gone down to, never
 * pushed over the tabs; a channel in front is swapped for the tapped one;
 * anything else (a record's screen, a task over a task) is pushed, so Back
 * returns to the screen the member was on. A thread's channel opens first,
 * then the thread is pushed over it, both in one tick: expo-router queues
 * them and dispatches each against the state the one before it left.
 */
export function openArrival(
  router: ArrivalRouter,
  arrival: Arrival,
  currentPathname?: string,
): void {
  const open = (path: string) => {
    const href = asRoute(path);
    if (isTabPath(path)) router.dismissTo(href);
    else if (
      currentPathname === SHELL_PATHS.channel &&
      path.split("?")[0] === SHELL_PATHS.channel
    )
      router.replace(href);
    else router.push(href);
  };
  if (!arrival.under) {
    open(arrival.path);
    return;
  }
  open(arrival.under);
  router.push(asRoute(arrival.path));
}
