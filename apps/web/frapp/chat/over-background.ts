import { createContext } from "react";

/**
 * A background is drawn behind the conversation's messages
 * (`./chat-background`), so the words sit on it, not on the pane. The words
 * drawn straight on it keep their own colours: every built-in's brightest
 * pixel is held dim enough for them (#6971). What does not hold is a
 * see-through fill (`fillActive`) over a paint: a task's pill's faint facts,
 * and a chapter-coloured link inside code, fall under the 4.5:1 Paul's pick
 * of 2026-12-03 (#6450) holds every background to, so there both paint an
 * opaque `raised` fill instead, as the phone's do. The phone's guard,
 * `apps/mobile/frapp/chat/chat-background-contrast.spec.ts`, measures it
 * over the same tokens.
 *
 * A context, not a prop, because the pill and code sit at every depth of a
 * row. The conversation sets it for its timeline.
 */
export const OverBackgroundContext = createContext(false);
