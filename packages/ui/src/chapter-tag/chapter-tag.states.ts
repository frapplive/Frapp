import type { chapterTagLook } from "./chapter-tag.look";
import type { ChapterTagProps } from "./chapter-tag.model";

type State = {
  props: ChapterTagProps;
  draws: (keyof typeof chapterTagLook.parts)[];
};

const WITH_ROLE: State["draws"] = ["frame", "stub", "letters", "rest", "role"];
const delta = { name: "Delta Nu Rho", mark_text: "ΔΝΡ", color: "#2f8f5b" };

export const chapterTagStates: Record<string, State> = {
  "a chapter and a role": {
    props: { chapter: delta, role: "President" },
    draws: WITH_ROLE,
  },
  "a dark color": {
    props: {
      chapter: { name: "Kappa Omega Rho", mark_text: "ΚΩΡ", color: "#8c2f4b" },
      role: "Social chair",
    },
    draws: WITH_ROLE,
  },
  "a council": {
    props: {
      chapter: {
        name: "Interfraternity Council",
        mark_text: "IFC",
        color: "#3f7bd1",
      },
      role: "VP Judicial",
    },
    draws: WITH_ROLE,
  },
  "someone with no job": {
    props: { chapter: delta },
    draws: ["frame", "stub", "letters"],
  },
  "no color, and no role any more": {
    props: { chapter: { ...delta, color: null } },
    draws: ["frame", "stub", "letters"],
  },
  "a chapter that was deleted, its name all that is left": {
    props: { chapter: { ...delta, mark_text: null, color: null } },
    draws: ["frame", "stub", "letters"],
  },
  "a role longer than its line": {
    props: {
      chapter: { ...delta, mark_text: "ΔΝΡ Upstate" },
      role: "New member educator and assistant recruitment chair for the spring",
    },
    draws: WITH_ROLE,
  },
};
