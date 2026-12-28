import type { LitWordsProps } from "./lit.model";

export const litStates: Record<string, LitWordsProps> = {
  "in a message": {
    text: "Formal deposit for the formal",
    words: ["formal"],
  },
  "in a name": { text: "Maya Kim", words: ["may"], tight: true },
  "an emoji": { text: "Formal 🎉 at 7 👍🏽", words: ["formal", "👍🏽"] },
  "nothing to light": { text: "house 🏠", words: [] },
};
