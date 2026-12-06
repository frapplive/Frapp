import { createContext } from "react";

/**
 * The words are drawn on the viewer's own bubble (Bubbles density,
 * `components.md` §11 § Bubbles): the chapter's `primary` fill under its
 * `onPrimary` text, the accent engine's AA-by-construction pair. A link or a
 * mention then takes the words' own colour, keeping its underline or weight,
 * and inline code and a task's pill paint an opaque pair of their own rather
 * than a see-through fill over the accent.
 */
export const OnAccentContext = createContext(false);
