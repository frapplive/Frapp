"use client";

import { createContext, useContext, useSyncExternalStore } from "react";
import { size } from "@repo/theme/tokens";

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
 * The window's form, kept current as it is resized. On the server there is
 * no window, so the widest form stands in: the shell mounts only in the
 * browser (behind its gates), and what the server does draw (`AppFrame`)
 * folds by breakpoint instead.
 */
export function useWindowForm(): WindowForm {
  const beside = useContext(PanelBesideContext);
  const form = useWholeWindowForm();
  return beside && form === "wide" ? "narrow" : form;
}

/**
 * The window's own form, whatever is docked in it: for a rule about the
 * screen it is on (a vote up on a wall), not the room a page has left.
 */
export function useWholeWindowForm(): WindowForm {
  return useSyncExternalStore(
    subscribe,
    () => windowFormFor(window.innerWidth),
    () => "wide" as const,
  );
}

/**
 * Whether Frapp Intelligence is docked beside the page (#7997). It is the
 * third column, so the page beside it keeps one of its own: a page reads its
 * form as narrow, and what it opens beside takes its room with a back arrow
 * (Messages shows the list or the conversation, a channel drops its members).
 * Only the shell sets it, around the page.
 */
export const PanelBesideContext = createContext(false);
