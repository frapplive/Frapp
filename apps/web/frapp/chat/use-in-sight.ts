"use client";

import { useWholeWindowForm } from "@repo/ui/web/window-form";
import { usePageSeen } from "../new-version/use-page-seen";
import { useShellPanelView } from "../shell/shell-panel";
import { usePaneFrame } from "../ui/pane-frame";

/**
 * Whether the pane this is called in is on screen, so what is in it is read.
 * Out of room it stays mounted: under what was opened over it, and under
 * Frapp Intelligence where that has the page's room. A page nobody has looked
 * at yet isn't read either.
 */
export function useInSight(): boolean {
  const seen = usePageSeen();
  const hidden = usePaneFrame()?.spot === "hidden";
  const wide = useWholeWindowForm() === "wide";
  const underPanel = useShellPanelView() !== null && !wide;
  return seen && !hidden && !underPanel;
}
