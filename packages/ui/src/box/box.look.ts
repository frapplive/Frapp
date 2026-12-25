import { look } from "../look/look";

/** A box to tick on paper, drawn by hand, and the tick in it. */
export const boxLook = look({
  name: "box",
  variants: { size: ["small"] },
  parts: {
    frame: {
      base: { width: 7, height: 7 },
      when: { size: { small: { width: 5, height: 5 } } },
    },
    line: { base: { stroke: "paper.ink" } },
    tick: { base: { stroke: "paper.ink" } },
  },
});
export type BoxLook = typeof boxLook;
