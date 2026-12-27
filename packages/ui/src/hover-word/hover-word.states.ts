import type { hoverWordLook } from "./hover-word.look";
import type { HoverWordSaid } from "./hover-word.model";

type Part = keyof typeof hoverWordLook.parts;

/** Everything a hover word can say, and the parts either drawing must show. */
export const hoverWordStates: Record<
  string,
  { said: HoverWordSaid; draws: Part[] }
> = {
  "a word": { said: { word: "Required event" }, draws: ["bubble", "word"] },
  "a word, and who and when": {
    said: { word: "Approved", detail: "Jordan Hale · Dec 3" },
    draws: ["bubble", "word", "detail"],
  },
  "a thing's own text": {
    said: { word: "Thursday, December 3 at 7:00 PM", verbatim: true },
    draws: ["bubble", "word"],
  },
};
