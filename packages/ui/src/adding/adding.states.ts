import type { addingLook } from "./adding.look";
import type { AddingProps } from "./adding.model";

type Part = keyof typeof addingLook.parts;

export const addingStates: Record<
  string,
  { props: AddingProps; draws: Part[] }
> = {
  "one more line": {
    props: { words: "Add a line" },
    draws: ["frame", "words"],
  },
};
