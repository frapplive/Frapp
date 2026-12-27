import type { wordMarkLook } from "./word-mark.look";
import {
  aboutMark,
  factSymbol,
  lockMark,
  statusSymbol,
  type WordMark,
} from "./word-mark.model";

type Part = keyof typeof wordMarkLook.parts;

/** Every mark, and the parts either drawing must show. */
export const wordMarkStates: Record<string, { is: WordMark; draws: Part[] }> = {
  "help beside a setting": {
    is: aboutMark({ word: "Points count from the first day of the semester." }),
    draws: ["mark"],
  },
  "who else sees a value": {
    is: aboutMark({ mark: "hidden", word: "Only you see this" }),
    draws: ["mark"],
  },
  "a lock beside a value": { is: lockMark({}), draws: ["mark"] },
  "a lock beside a page's name": {
    is: aboutMark({ mark: "lock", beside: "title", word: "Officers only" }),
    draws: ["mark"],
  },
  "a fact": {
    is: factSymbol({ symbol: "lock", word: "Officers only" }),
    draws: ["mark"],
  },
  "a fact in words, from Frapp": {
    is: factSymbol({
      symbol: "building",
      word: "Being built",
      label: "Being built",
      tone: "gold",
    }),
    draws: ["mark", "label"],
  },
  "a status": { is: statusSymbol({ status: "done" }), draws: ["mark"] },
  "a status, and who and when": {
    is: statusSymbol({
      status: "waiting",
      word: "Late",
      detail: "Luke Anders · Monday, November 2",
    }),
    draws: ["mark"],
  },
};
