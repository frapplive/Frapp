import type { HeldLineDrawn, HeldLineProps } from "./held-line.model";

/** Everything that can stand in the words' place, and what it shows. */
export const heldLineStates: Record<
  string,
  { props: HeldLineProps; draws: Omit<HeldLineDrawn, "label"> }
> = {
  "a channel only officers post in": {
    props: { line: "Only officers post here" },
    draws: {
      why: "closed",
      symbol: "lock",
      words: "Only officers post here",
      left: null,
    },
  },
  "timed out, with how long is left": {
    props: {
      hold: {
        kind: "timeout",
        title: "Timed out",
        detail: "42 minutes left",
        label: "Timed out, 42 minutes left",
        endsAt: 0,
      },
    },
    draws: {
      why: "held",
      symbol: "time",
      words: "Timed out",
      left: "42 minutes left",
    },
  },
  "muted here, with no end": {
    props: {
      hold: {
        kind: "mute",
        title: "Muted in #general",
        detail: null,
        label: "Muted in #general",
        endsAt: null,
      },
    },
    draws: {
      why: "held",
      symbol: "mute",
      words: "Muted in #general",
      left: null,
    },
  },
};
