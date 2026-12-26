import type { pointsLook } from "./points.look";
import type { PointProps } from "./points.model";

type Part = keyof typeof pointsLook.parts;

export const pointStates: Record<
  string,
  { props: PointProps<unknown>; draws: Part[] }
> = {
  "a line": {
    props: { words: "Formal tickets go on sale January 4" },
    draws: ["point", "mark", "dot", "said", "words"],
  },
};
