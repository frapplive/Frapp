import { createContext } from "react";

/**
 * A background is drawn behind the conversation's messages
 * (`./chat-background`), so the words sit on it, not on the screen's ground.
 * The faint text a conversation draws there (a message's time and edited
 * mark, a deleted message's words, a day's line, the lines at the top of the
 * history) then steps up to `textMuted`: `textFaint` measures 4.28:1 on
 * Holiday's brightest pixel and 4.30:1 on Hanukkah's, under the 4.5:1
 * Paul's pick of 2026-12-03 (#6450) holds every background to. A task's
 * pill paints an opaque fill there instead of its see-through one, for the
 * same reason. `chat-background-contrast.spec.ts` measures all of it.
 *
 * A context, not a prop, because the words that step up sit at every depth
 * of a row. The channel screen sets it for its conversation.
 */
export const OverBackgroundContext = createContext(false);
