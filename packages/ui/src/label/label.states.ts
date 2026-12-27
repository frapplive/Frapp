import type { labelLook } from "./label.look";
import type { LabelWord } from "./label.model";

type Part = keyof typeof labelLook.parts;

/** What a ticket can have printed on it, and the parts either drawing shows. */
export const labelStates: Record<
  string,
  { props: { labels: LabelWord[] }; draws: Part[] }
> = {
  "an event's": {
    props: {
      labels: [
        { word: "Chapter", ink: "plain" },
        { word: "Required", ink: "bad" },
        { word: "10 points", ink: "plain" },
      ],
    },
    draws: ["row", "frame", "word", "frame", "word", "frame", "word"],
  },
  "one that went well": {
    props: { labels: [{ word: "Attended", ink: "good" }] },
    draws: ["row", "frame", "word"],
  },
};
