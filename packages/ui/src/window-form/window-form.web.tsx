"use client";

import { size } from "@repo/theme/tokens";
import { useSyncExternalStore } from "react";

/**
 * How much of the shell the window has room for (R15Shell):
 *
 * - `wide`: the sidebar, the page and what opened beside it.
 * - `narrow`: the third column goes first. The sidebar and the page keep
 *   their sizes, and what opens beside takes the middle with a back arrow.
 *   Nothing ever slides over the page (Paul's standing rule).
 * - `rail`: narrower still, the sidebar folds to symbols and the channel
 *   list is one press away, under Messages.
 */
export type WindowForm = "wide" | "narrow" | "rail";

export function windowFormFor(width: number): WindowForm {
  if (width < size.windowRail) return "rail";
  return width < size.windowNarrow ? "narrow" : "wide";
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

/**
 * The window's own form, kept current as it is resized, whatever is docked in
 * it: for a rule about the screen it is on (a menu's second list, a vote up on
 * a wall), not the room a page has left. On the server there is no window, so
 * the widest form stands in.
 */
export function useWholeWindowForm(): WindowForm {
  return useSyncExternalStore(
    subscribe,
    () => windowFormFor(window.innerWidth),
    () => "wide" as const,
  );
}
