import type { historyLook } from "./history.look";
import type { HistoryProps } from "./history.model";

type Part = keyof typeof historyLook.parts;

/**
 * Every state a history can be in, and the parts either drawing must show in
 * it, in order. Written out, not worked out from the model.
 */
export const historyStates: Record<
  string,
  { props: HistoryProps; draws: Part[] }
> = {
  "a few things": {
    props: {
      items: [
        {
          id: "met",
          symbol: null,
          title: "Devin met them in person",
          line: "Yesterday",
        },
        {
          id: "moved",
          symbol: null,
          title: "Aaron opened a vote",
          line: "Tuesday",
          end: "Locked",
        },
        { id: "added", symbol: null, title: "You added them", line: "June 6" },
      ],
    },
    draws: [
      "frame",
      ...["item", "side", "symbol", "thread", "words", "title", "line"],
      ...["item", "side", "symbol", "thread", "words", "title", "line", "end"],
      ...["item", "side", "symbol", "words", "title", "line"],
    ] as Part[],
  },
  "one thing with no day": {
    props: { items: [{ id: "one", symbol: null, title: "Added long ago" }] },
    draws: ["frame", "item", "side", "symbol", "words", "title"],
  },
};
