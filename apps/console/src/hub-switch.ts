/**
 * Whether the console has a Hub. Off for now (Paul, 2026-12-06, #7172: "I'm
 * not really using it"; his Claude chats are the hub until there is a better
 * system). While false no answer start is made, and no start of an hour is
 * kept back for one (starts.ts `ANSWER_RESERVE`). The Hub's pages are gone
 * (#7179): `/hub` and every path under it go to the Queue, and nothing in the
 * console can ask for an answer. So setting this to true does not bring the
 * Hub back: it would only hold starts back for answers nobody can ask for.
 * The tables, their rows and the agents' message tools are untouched.
 * `createStarts` and `createQueue` take a `hub` that defaults to this, only so
 * specs keep running the dark code until it is removed (#7274).
 *
 * In a file of its own, importing nothing: starts.ts reads it, and hub.ts
 * reaches starts.ts through agent-talk.ts and settings.ts, so from there it
 * would be read before it was set.
 */
export const HUB_ENABLED: boolean = false;
/** What an answer start is refused with while the Hub is off. */
export const HUB_OFF = "The Hub is off for now (#7172).";
