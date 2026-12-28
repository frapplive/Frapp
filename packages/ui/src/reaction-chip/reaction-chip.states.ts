import type { ReactionChipProps } from "./reaction-chip.model";

const thumbs = {
  emoji: "👍",
  count: 3,
  mine: false,
  label: "3 reacted with 👍",
  enabled: true,
};

/** Every state a chip can be in. */
export const reactionChipStates: Record<string, ReactionChipProps> = {
  "others' reaction": thumbs,
  "one of yours": {
    ...thumbs,
    emoji: "🎉",
    count: 12,
    mine: true,
    label: "12 reacted with 🎉",
  },
  "one where you can't react": { ...thumbs, count: 1, enabled: false },
};
