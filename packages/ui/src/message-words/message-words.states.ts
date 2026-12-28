import type {
  MessageMarksProps,
  MessageWordsProps,
} from "./message-words.model";

export const messageWordsStates: Record<string, MessageWordsProps> = {
  "someone's words": {},
  "on your own bubble": { own: true },
  "a message that was deleted": { quiet: true },
  "in the pinned list": { size: "row" },
  "still on its way": { sending: true },
};

export const messageMarksStates: Record<string, MessageMarksProps> = {
  "after the words": { marks: [{ says: "Edited" }, { says: "Pinned" }] },
  "a flag, under a card": {
    marks: [
      { says: "Pinned" },
      { says: "Important · flagged by Maya Kim", important: true },
    ],
    under: true,
  },
};
