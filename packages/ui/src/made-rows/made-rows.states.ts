import type { MadeRowsProps } from "./made-rows.model";

export const madeRowsStates: Record<string, MadeRowsProps> = {
  "on its way": {
    rows: [
      {
        key: "you",
        words: "Sam Lee, President",
        state: "done",
        spoken: "Sam Lee, President, done",
      },
      {
        key: "channels",
        words: "Your channels",
        state: "doing",
        spoken: "Your channels, on the way",
      },
    ],
  },
  "one that couldn't be read": {
    rows: [
      {
        key: "roles",
        words: "Your roles",
        state: "missed",
        spoken: "Your roles",
      },
    ],
  },
};
