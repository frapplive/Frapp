import { useEffect, useRef, type RefObject } from "react";

/**
 * Whether what is calling is still on screen, for work that ends after it may
 * have gone: closing a form then would close whatever is open instead.
 */
export function useStillHere(): RefObject<boolean> {
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return here;
}
