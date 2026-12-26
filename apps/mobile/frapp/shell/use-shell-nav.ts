import { useCallback, useEffect, useRef } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { isTabPath } from "./places";

/**
 * How the shell opens a path. A tab is reached by going down to the tabs
 * (`dismissTo`), never by pushing a second copy of it over them; everything
 * else is pushed, so back from it lands where the press was
 * (`spec/ui/mobile/navigation.md` § Going back).
 *
 * A push adds a screen each time, so a screen pushes once a visit: a second
 * press that lands before the new screen covers the first (a double tap)
 * would stack a second copy. The latch is a ref, claimed in the press, and
 * released when the screen has focus again.
 */
export function useShellNav(): (path: string) => void {
  const { open, release } = useLatchedNav();
  useFocusEffect(release);
  return open;
}

/** A second press this soon after the first is the same one (ms). */
export const ONE_PRESS = 1000;

/**
 * The same for the bar, which is over every screen and in none of them: its
 * latch is released when it is over another one, or back over this one
 * (`screen`, `null` while the bar is away). It also lets go by itself, since
 * a page opened from itself (Resources from Resources) brings no new screen.
 */
export function useBarNav(screen: string | null): (path: string) => void {
  const { open, release } = useLatchedNav(ONE_PRESS);
  useEffect(() => {
    if (screen !== null) release();
  }, [screen, release]);
  return open;
}

/** `holds`: how long a press keeps the next from pushing, at most. */
function useLatchedNav(holds = Infinity) {
  const router = useRouter();
  const pushed = useRef(-Infinity);
  const release = useCallback(() => {
    pushed.current = -Infinity;
  }, []);
  const open = useCallback(
    (path: string) => {
      if (isTabPath(path)) {
        router.dismissTo(path);
        return;
      }
      const now = Date.now();
      if (now - pushed.current < holds) return;
      pushed.current = now;
      router.push(path);
    },
    [router, holds],
  );
  return { open, release };
}
