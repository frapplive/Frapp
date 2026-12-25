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

/**
 * The same for the bar, which is over every screen and in none of them: its
 * latch is released when it is back (`shown`).
 */
export function useBarNav(shown: boolean): (path: string) => void {
  const { open, release } = useLatchedNav();
  useEffect(() => {
    if (shown) release();
  }, [shown, release]);
  return open;
}

function useLatchedNav() {
  const router = useRouter();
  const pushed = useRef(false);
  const release = useCallback(() => {
    pushed.current = false;
  }, []);
  const open = useCallback(
    (path: string) => {
      if (isTabPath(path)) {
        router.dismissTo(path);
        return;
      }
      if (pushed.current) return;
      pushed.current = true;
      router.push(path);
    },
    [router],
  );
  return { open, release };
}
