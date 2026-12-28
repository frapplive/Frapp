import type { FoundMessageProps } from "./found-message.model";

const hit = {
  createdAt: "2026-09-14T19:42:00Z",
  author: "Sam Lee",
  avatar: null,
  tint: null,
  place: null,
  text: "Formal deposit is due Friday, bring it to the formal table.",
};

export const foundMessageStates: Record<string, FoundMessageProps> = {
  "in this conversation": { hit, words: ["formal"] },
  "in another one": {
    hit: { ...hit, author: "Maya Kim 🏈", place: "in # Cabinet" },
    words: ["deposit"],
  },
  "a long one": {
    hit: {
      ...hit,
      text: "The formal is on the 14th. Doors open at seven, dinner is at eight, and the buses leave the house at half past six. If you are driving, park behind the chapter room and bring the slip we handed out on Monday.",
    },
    words: ["formal"],
  },
};
