import { useEffect, useRef } from "react";
import { useRouter } from "expo-router";

/**
 * Leaves a page whose work is done: back to the page it was opened from, or
 * to `path` where a link opened it. A page already left does nothing, or the
 * one under it would go too.
 */
export function useBackTo(path: string): () => void {
  const router = useRouter();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return () => {
    if (!mounted.current) return;
    if (router.canGoBack()) router.back();
    else router.replace(path);
  };
}
