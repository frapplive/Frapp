import type { decisionLook } from "./decision.look";
import type { DecisionProps } from "./decision.model";

type Part = keyof typeof decisionLook.parts;

/**
 * Every state a decision can be in, and the parts either drawing must show in
 * it, in order. Written out, not worked out from the model.
 */
export const decisionStates: Record<
  string,
  { props: DecisionProps<unknown>; draws: Part[] }
> = {
  "one everyone agreed on": {
    props: {
      outcome: "passed",
      title: "New member education on Wednesdays",
      text: "It meets on Wednesdays for the rest of the semester.",
    },
    draws: ["frame", "disc", "body", "title", "text"],
  },
  "one that passed a vote": {
    props: {
      outcome: "passed",
      title: "Social budget of $2,400",
      vote: { words: "Passed 17 to 1", share: 17 / 18 },
    },
    draws: [
      ...(["frame", "disc", "body", "title"] as const),
      ...(["vote", "track", "fill", "count"] as const),
    ],
  },
  "one that didn't": {
    props: {
      outcome: "failed",
      title: "Move formal to March",
      vote: { words: "Didn't pass, 12 to 20", share: 12 / 32 },
    },
    draws: [
      ...(["frame", "disc", "body", "title"] as const),
      ...(["vote", "track", "fill", "count"] as const),
    ],
  },
  "one left for another day": {
    props: {
      outcome: "tabled",
      title: "New composite photographer",
      vote: { words: "From December 12", share: null },
    },
    draws: ["frame", "disc", "body", "title", "vote", "count"],
  },
  "one being written": {
    props: {
      outcome: "passed",
      title: "Raise the social budget to $2,400",
      remove: (it) => it,
      children: "Passed 5 to 1",
    },
    draws: ["frame", "disc", "body", "title", "set"],
  },
};
