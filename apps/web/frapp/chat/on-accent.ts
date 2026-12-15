import { createContext, useContext } from "react";
import { OverBackgroundContext } from "./over-background";

/**
 * The words are drawn on the viewer's own bubble (Bubbles density,
 * `components.md` §11 § Bubbles): the chapter's `accent-primary` fill under
 * its `accent-on-primary` text, the accent engine's AA-by-construction pair.
 * A link then takes the words' own colour and keeps its underline, and a
 * mention, inline code and a task's or record's pill each paint an opaque
 * pair of their own rather than a see-through fill over the accent. The
 * phone's twin is `apps/mobile/frapp/chat/on-accent.ts`.
 *
 * A context, not a prop, because the pills and code sit at every depth of
 * the words. The row sets it around its own bubble.
 */
export const OnAccentContext = createContext(false);

/**
 * Whether a fill in the words must be opaque (`raised`) rather than a
 * see-through `fillActive`: over a chat background (`OverBackgroundContext`)
 * or on the viewer's own bubble. Code and the task and record pills read it,
 * so the rule lives once.
 */
export function useOpaqueFill(): boolean {
  const overBackground = useContext(OverBackgroundContext);
  const onAccent = useContext(OnAccentContext);
  return overBackground || onAccent;
}
