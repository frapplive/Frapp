"use client";

import { useContext } from "react";
import { useWholeWindowForm } from "@repo/ui/web/window-form";
import { usePageSeen } from "../new-version/use-page-seen";
import { useShellPanelView } from "../shell/shell-panel";
import { ScreenContext } from "../shell/use-address";
import { usePaneFrame } from "../ui/pane-frame";

/**
 * Whether the pane this is called in is on screen, so what is in it is read.
 * Out of sight it stays mounted: under what was opened over it, under Frapp
 * Intelligence where that has the page's room, and under Settings, which
 * blurs every page behind it. A page nobody has looked at yet isn't read
 * either.
 */
export function useInSight(): boolean {
  const seen = usePageSeen();
  const hidden = usePaneFrame()?.spot === "hidden";
  const wide = useWholeWindowForm() === "wide";
  const underPanel = useShellPanelView() !== null && !wide;
  const underWindow = useContext(ScreenContext)?.size === "window";
  return seen && !hidden && !underPanel && !underWindow;
}
