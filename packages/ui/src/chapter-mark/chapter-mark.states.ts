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
  "a member chapter, in a council's list": {
    name: "Delta Nu Rho",
    text: null,
    size: "wide",
    color: "#2f8f5b",
  },
  "one of several a candidate picked": {
    name: "Kappa Omega Rho",
    text: null,
    size: "small",
    color: "#8c2f4b",
  },
  "bare, on a card of its color": {
    name: "Delta Nu Rho",
    text: null,
    size: "bare",
    on: "#2f8f5b",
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
