import type { padLook } from "./pad.look";
import type { PadLineProps } from "./pad.model";

type Part = keyof typeof padLook.parts;

const LINE: Part[] = ["row", "box", "words", "title", "when"];

/** Every state a line on a pad can be in, and what either drawing shows. */
export const padLineStates: Record<
  string,
  { props: PadLineProps; draws: Part[] }
> = {
  "one to do": {
    props: { title: "Order pizza", when: "Due today at 5 PM", box: "open" },
    draws: LINE,
  },
  "one that is late": {
    props: {
      title: "Fall budget review",
      when: "Due yesterday",
      late: true,
      box: "open",
    },
    draws: LINE,
  },
  "one just ticked": {
    props: { title: "Order pizza", when: "Done today", box: "done" },
    draws: LINE,
  },
  "one that is open": {
    props: {
      title: "Order pizza",
      when: "Due yesterday",
      late: true,
      box: "open",
      current: true,
    },
    draws: LINE,
  },
  "one with no day": {
    props: { title: "Thank the Founders Day speakers", box: "open" },
    draws: ["row", "box", "words", "title"],
  },
};
