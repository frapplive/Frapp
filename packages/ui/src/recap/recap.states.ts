import type { RecapFootProps, RecapLineProps, RecapProps } from "./recap.model";

const noop = () => {};

export type RecapState = Omit<RecapProps, "children"> & {
  lines: readonly Omit<RecapLineProps<never>, "small">[];
  foot?: Omit<RecapFootProps, "small">;
};

const head = {
  title: "While you were away",
  since: "since yesterday 9:40 PM",
  close: { label: "Close While you were away", word: "Close", onPress: noop },
};
const track = "While you were away line";
const summed: Omit<RecapState, "small"> = {
  ...head,
  lines: [
    {
      symbol: "mention",
      forYou: true,
      says: "Can you bring the canopy tent on Saturday?",
      from: "general · Jordan Park",
      track,
      onPress: noop,
    },
    {
      symbol: "event",
      says: "Tailgate setup moved to 9 in lot C, two hours before the first shift, and everyone on it needs a wristband",
      from: "social · Sam Lee",
      track,
      onPress: noop,
    },
  ],
  foot: {
    whose: "Frapp Intelligence",
    more: {
      label: "Show 2 more",
      track: "Show more",
      open: false,
      onPress: noop,
    },
  },
};
const channels: Omit<RecapState, "small"> = {
  ...head,
  lines: [
    {
      symbol: "mention",
      forYou: true,
      says: "general",
      from: "Jordan: can you bring the tent?",
      channel: { mentions: 2 },
      track,
      onPress: noop,
    },
    {
      symbol: "channel",
      says: "intramurals",
      channel: { mentions: 0 },
      track,
      onPress: noop,
    },
  ],
};

export const recapStates: Record<string, RecapState> = {
  "what mattered": summed,
  "in a sidebar": { ...summed, small: true },
  "a channel each": channels,
  "a channel each, in a sidebar": { ...channels, small: true },
  "every line shown": {
    ...summed,
    foot: { whose: "Frapp Intelligence" },
  },
};
