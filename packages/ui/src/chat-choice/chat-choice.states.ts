import type { ChatChoiceProps } from "./chat-choice.model";

type Part = "row" | "line" | "mark" | "named" | "label" | "count" | "names";

/** Every state a row can be in, and the parts either drawing shows in it. */
export const chatChoiceStates: Record<
  string,
  { props: ChatChoiceProps; draws: Part[] }
> = {
  "a poll's option": {
    props: {
      pick: "one",
      label: "Friday the 14th",
      count: "2 · 33%",
      share: 0.33,
      held: false,
      off: false,
      says: "Friday the 14th, 2 votes, 33%",
    },
    draws: ["row", "line", "mark", "named", "label", "count"],
  },
  "the one you picked": {
    props: {
      pick: "one",
      label: "Saturday the 15th",
      count: "4 · 67%",
      share: 0.67,
      held: true,
      off: false,
      says: "Saturday the 15th, 4 votes, 67%",
    },
    draws: ["row", "line", "mark", "named", "label", "count"],
  },
  "one of any you like, once the poll is over": {
    props: {
      pick: "any",
      label: "Bowling, then dinner at the place by the river",
      count: "5 · 50%",
      share: 0.5,
      held: false,
      off: true,
      says: "Bowling, then dinner at the place by the river, 5 votes, 50%",
    },
    draws: ["row", "line", "mark", "named", "label", "count"],
  },
  "a place with a limit": {
    props: {
      pick: "take",
      label: "Water station",
      count: "3 of 5",
      share: 0.6,
      held: false,
      off: false,
      says: "Sign up: Water station",
      spoken: "3 of 5 signed up",
      names: "Jordan, Maya and Theo",
    },
    draws: ["row", "line", "named", "label", "count", "names"],
  },
  "a place you hold": {
    props: {
      pick: "take",
      label: "Finish line",
      count: "2 of 4",
      share: 0.5,
      held: true,
      off: false,
      says: "Give up: Finish line",
      spoken: "2 of 4 signed up",
      names: "You and Priya",
    },
    draws: ["row", "line", "named", "label", "mark", "count", "names"],
  },
  "a place that is full": {
    props: {
      pick: "take",
      label: "Check-in table",
      count: "Full",
      share: 1,
      held: false,
      gone: true,
      off: true,
      says: "Full: Check-in table",
      spoken: "2 of 2 signed up",
    },
    draws: ["row", "line", "named", "label", "count"],
  },
  "an answer with no limit": {
    props: {
      pick: "take",
      label: "Going",
      count: "12",
      share: null,
      held: false,
      off: false,
      says: "Answer: Going",
      spoken: "12 people",
    },
    draws: ["row", "line", "named", "label", "count"],
  },
};
