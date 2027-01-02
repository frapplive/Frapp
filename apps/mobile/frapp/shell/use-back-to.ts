import { useEffect, useRef } from "react";
import { useIsFocused, useRouter } from "expo-router";

/**
 * Whether this page is the one in front, asked when a slow answer wants to
 * move on from it. A page that was left, or that another covers, is not.
 */
export function useInFront(): () => boolean {
  const focused = useIsFocused();
  const inFront = useRef(focused);
  useEffect(() => {
    inFront.current = focused;
    return () => {
      inFront.current = false;
    };
  }, [focused]);
  return () => inFront.current;
}

/**
 * Leaves a page whose work is done: back to the page it was opened from, or
 * to `path` where a link opened it. It does nothing once the page isn't in
 * front, or the one that is would go instead.
 */
export function useBackTo(path: string): () => void {
  const router = useRouter();
  const inFront = useInFront();
  return () => {
    if (!inFront()) return;
    if (router.canGoBack()) router.back();
    else router.replace(path);
  };
}
