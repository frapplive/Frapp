"use client";

import { useSyncExternalStore } from "react";
import { webSize } from "@repo/theme/tokens";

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
  if (width < webSize.windowRail) return "rail";
  return width < webSize.windowNarrow ? "narrow" : "wide";
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

/**
 * The window's form, kept current as it is resized. On the server there is
 * no window, and the shell mounts only in the browser (behind its gates),
 * so the widest form stands in.
 */
export function useWindowForm(): WindowForm {
  return useSyncExternalStore(
    subscribe,
    () => windowFormFor(window.innerWidth),
    () => "wide",
  );
}
