import type { MarkedChapter } from "../chapter-mark/chapter-mark.model";
import type { MarkRowProps } from "./mark-row.model";

const chapter = (
  name: string,
  color: string,
  mark_text: string | null = null,
): MarkedChapter => ({ name, color, mark_text });

const chapters = [
  chapter("Alpha Theta Rho", "#c2473d"),
  chapter("Beta Theta Omega", "#3e7bd6", "ΒΘΩ"),
  chapter("Delta Nu Rho", "#2f8f5b"),
  chapter("Epsilon Rho Phi", "#d9a53a"),
  chapter("Kappa Omega Rho", "#8c2f4b"),
  chapter("Theta Rho Kappa", "#2a9d9a"),
];

export const markRowStates: Record<string, MarkRowProps> = {
  "one of them": { chapters: chapters.slice(0, 1), shown: 3 },
  "one more than fits": { chapters: chapters.slice(0, 4), shown: 3 },
  "more than fit": { chapters, shown: 3 },
  "one that has left": {
    chapters: [
      ...chapters.slice(0, 1),
      { name: "Former chapter", mark_text: null, color: null },
    ],
    shown: 3,
  },
  "on a tile of its own": { chapters, shown: 4, size: "wide" },
};
