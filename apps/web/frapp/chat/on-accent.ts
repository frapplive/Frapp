import { createContext } from "react";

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
