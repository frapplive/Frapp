import type { ChapterMarkProps } from "./chapter-mark.model";

const beta = { name: "Beta Theta Pi" };

export const chapterMarkStates: Record<string, ChapterMarkProps> = {
  "in a row": beta,
  "another chapter's, in a list": {
    name: "Sigma Alpha Epsilon",
    text: "ΣAE Ohio",
    size: "wide",
    tone: "neutral",
  },
  "another chapter's picture, in a list": {
    name: "Sigma Alpha Epsilon",
    logoUrl: "/brand/signet-emblem-B.png",
    size: "wide",
    tone: "neutral",
  },
  "at the head of a list": { ...beta, size: "large" },
  "on its own page": { ...beta, size: "page" },
  "on a dark plate": { ...beta, size: "large", on: "#6b1024" },
  "on a bright plate": { ...beta, size: "large", on: "#f2c230" },
};
