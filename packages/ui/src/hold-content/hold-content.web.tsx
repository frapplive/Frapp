"use client";

import { useLayoutEffect } from "react";
import { holdContent } from "./hold-content.model";

export {
  contentIsLoading,
  setContentGate,
  setKeyPress,
} from "./hold-content.model";

/**
 * Held by the shared skeleton while it shows (#7604): a page's content is not
 * there while any skeleton is. A layout effect, so a skeleton drawn in the
 * same commit as its page's marker holds before the marker arms.
 */
export function useHoldContent(showing = true): void {
  useLayoutEffect(() => (showing ? holdContent() : undefined), [showing]);
}

/**
 * `useHoldContent` for a loading shape that is not the shared `Skeleton` (a
 * file's page, a card's placeholder row): drawn beside it while it shows.
 */
export function HoldContent(): null {
  useHoldContent();
  return null;
}
