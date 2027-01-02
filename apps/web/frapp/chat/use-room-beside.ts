"use client";

import { useContext } from "react";
import { PanelBesideContext } from "../shell/use-window-form";
import { usePaneFrame } from "../ui/pane-frame";

/**
 * Whether the page has room for a column of its own beside it: Messages'
 * list, a channel's members. It gives way to whatever stands at the page's
 * side, so the conversation keeps its width. In the frame the server draws,
 * which has no window to ask, a breakpoint says instead.
 */
export function useRoomBeside(): boolean {
  const frame = usePaneFrame();
  const panelBeside = useContext(PanelBesideContext);
  return frame
    ? frame.spot === "middle" && frame.room && !frame.taken
    : !panelBeside;
}
