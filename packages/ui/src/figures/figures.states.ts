import type { figuresLook } from "./figures.look";
import type { Figure, FiguresProps } from "./figures.model";

type Part = keyof typeof figuresLook.parts;

const POINTS: Figure = { key: "points", figure: "60", label: "Points" };
const SERVICE: Figure = {
  key: "service",
  figure: "2.5",
  label: "Service hours",
};
const STUDY: Figure = { key: "study", figure: "14.9", label: "Study hours" };

const around: FiguresProps["around"] = (_, drawn) => drawn;

/** Every state the numbers can be in, and the parts both drawings must show. */
export const figuresStates: Record<
  string,
  { props: FiguresProps; draws: Part[] }
> = {
  "all three": {
    props: { figures: [POINTS, SERVICE, STUDY], around },
    draws: [
      "frame",
      "cell",
      "figure",
      "label",
      "cell",
      "figure",
      "label",
      "cell",
      "figure",
      "label",
    ],
  },
  "a chapter that keeps points alone": {
    props: { figures: [POINTS], around },
    draws: ["frame", "cell", "figure", "label"],
  },
};
