import type { tearLook } from "./tear.look";
import type { TearProps } from "./tear.model";

type Part = keyof typeof tearLook.parts;

const DRAWS: Part[] = [
  "frame",
  "bite",
  "stub",
  "body",
  "seam",
  "line",
  "stub",
  "body",
  "holes",
  "bite",
  "stub",
  "body",
];

/** Every state a tear can be in, and the parts either drawing must show in it. */
export const tearStates: Record<string, { props: TearProps; draws: Part[] }> = {
  "a ticket's": {
    props: { stub: { color: "amber" }, body: "amber" },
    draws: DRAWS,
  },
  "one that is over": {
    props: { stub: { worn: "sky" }, body: "sky", size: "small" },
    draws: DRAWS,
  },
  "the one coming up": {
    props: { stub: { color: "amber" }, body: "amber", size: "next" },
    draws: DRAWS,
  },
};
