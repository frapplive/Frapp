import type { takeLook } from "./take.look";
import type { TakeProps } from "./take.model";

type Part = keyof typeof takeLook.parts;

/** Every state a card's button can be in, and the parts either drawing shows. */
export const takeStates: Record<string, { props: TakeProps; draws: Part[] }> = {
  "one to press": { props: { word: "Claim" }, draws: ["frame", "word"] },
  "one that may be left alone": {
    props: { word: "Add", quiet: true },
    draws: ["frame", "word"],
  },
  "one that can't be pressed now": {
    props: { word: "Claim", held: true },
    draws: ["frame", "word"],
  },
};
