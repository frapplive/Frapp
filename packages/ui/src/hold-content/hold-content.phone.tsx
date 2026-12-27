import { useLayoutEffect } from "react";
import { useInFront } from "../in-front/in-front.phone";
import { holdContent } from "./hold-content.model";

export { setContentGate, setKeyPress } from "./hold-content.model";

/**
 * Held by the shared skeleton while it shows on the screen in front (#7604):
 * a screen left mounted under another (a channel under its thread) never
 * holds the one on top. A layout effect, so a skeleton drawn in the same
 * commit as the route's marker holds before the marker arms.
 */
export function useHoldContent(showing = true): void {
  const holds = useInFront() && showing;
  useLayoutEffect(() => (holds ? holdContent() : undefined), [holds]);
}
