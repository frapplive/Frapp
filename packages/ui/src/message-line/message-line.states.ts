import type { MessageLineProps } from "./message-line.model";

const nothing = () => undefined;
type Part = "row" | "said" | "words" | "action" | "label";

/** Every line that stands under a message, and the parts it draws. */
export const messageLineStates: Record<
  string,
  { props: MessageLineProps; draws: Part[] }
> = {
  "one that didn't send": {
    props: {
      ink: "bad",
      says: "Not sent",
      actions: [
        { label: "Retry", onPress: nothing },
        { label: "Delete", danger: true, onPress: nothing },
      ],
    },
    draws: ["row", "said", "words", "action", "label", "action", "label"],
  },
  "one that never will": {
    props: {
      ink: "bad",
      says: "Polls are turned off for your chapter.",
      actions: [{ label: "Delete", danger: true, onPress: nothing }],
    },
    draws: ["row", "said", "words", "action", "label"],
  },
  "a hint, under your own bubble": {
    props: {
      symbol: "event",
      says: "Friday, January 8 at 7 PM",
      spoken: "Only you see this",
      actions: [{ label: "Make it an event", onPress: nothing }],
      dismiss: { label: "Dismiss", onPress: nothing },
      own: true,
    },
    draws: ["row", "said", "words", "action", "label"],
  },
  "an offer, its answer on the way": {
    props: {
      actions: [
        { label: "Make an album", onPress: nothing },
        { label: "Keep them all here", onPress: nothing, pending: true },
      ],
      dismiss: { label: "Dismiss", onPress: nothing },
    },
    draws: ["row", "action", "label", "action", "label"],
  },
  "something done": {
    props: {
      symbol: "check",
      symbolInk: "good",
      actions: [
        { label: "On tomorrow's agenda", onPress: nothing, opens: true },
      ],
    },
    draws: ["row", "said", "action", "label"],
  },
};
