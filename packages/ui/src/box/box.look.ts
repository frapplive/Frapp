import { look } from "../look/look";

/** A box to tick, drawn by hand, and the tick in it: in ink on light paper, and in
 * light on dark. */
export const boxLook = look({
  name: "box",
  variants: { size: ["small"], on: ["dark"] },
  parts: {
    frame: {
      base: { width: 7, height: 7 },
      when: { size: { small: { width: 5, height: 5 } } },
    },
    line: {
      base: { stroke: "paper.ink" },
      when: { on: { dark: { stroke: "paper.inkLight" } } },
    },
    tick: {
      base: { stroke: "paper.ink" },
      when: { on: { dark: { stroke: "paper.inkLight" } } },
    },
  },
});
export type BoxLook = typeof boxLook;
