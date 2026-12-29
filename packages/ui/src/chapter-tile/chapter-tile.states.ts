import type { ChapterTileProps } from "./chapter-tile.model";

const track = "gallery: chapter tile";
const dark = { name: "Zeta Omega Chi", mark_text: null, color: "#7a55c7" };
const lit = { name: "Delta Nu Rho", mark_text: "ΔΝΡ", color: "#2f8f5b" };

export const chapterTileStates: Record<string, ChapterTileProps> = {
  "nobody yet": { chapter: dark, count: "0 of 6", share: 0, track },
  "some of what was asked": {
    chapter: dark,
    count: "4 of 6",
    share: 4 / 6,
    track,
  },
  enough: { chapter: lit, count: "8 of 6", share: 1, track },
  "enough, on a deep color": {
    chapter: { name: "Kappa Omega Rho", mark_text: null, color: "#5a1024" },
    count: "6 of 6",
    share: 1,
    track,
  },
  "open beside the page": {
    chapter: lit,
    count: "8 of 6",
    share: 1,
    current: true,
    track,
  },
  "nothing was asked": { chapter: dark, count: "4", share: null, track },
  "only read": { chapter: lit, count: "6 of 6", share: 1 },
};
