"use client";

import { useContext } from "react";
import { usePageSeen } from "../new-version/use-page-seen";
import { PanesCoveredContext, usePaneFrame } from "./pane-frame";

/**
 * Whether the pane this is called in is on screen: a conversation in it is
 * read and its pushes are held back, and a recording's controls are there to
 * press. It stays mounted out of sight: under what was opened over it where
 * there is no room, and under what the shell puts over every pane
 * (`PanesCoveredContext`). A box or a card leaves
 * the page in view behind it. A page nobody has looked at yet isn't read
 * either.
 */
export function useInSight(): boolean {
  const seen = usePageSeen();
  const hidden = usePaneFrame()?.spot === "hidden";
  const covered = useContext(PanesCoveredContext);
  return seen && !hidden && !covered;
}
