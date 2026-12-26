import type { classCardLook } from "./class-card.look";
import type { ClassCardProps } from "./class-card.model";

type Part = keyof typeof classCardLook.parts;

/**
 * Every state a class card can be in, and the parts either drawing must show
 * in it, in order. Written out, not worked out from the model.
 */
export const classCardStates: Record<
  string,
  { props: ClassCardProps; draws: Part[] }
> = {
  "a class with files": {
    props: {
      code: "MATH 2010",
      name: "Calculus II",
      line: "3 files",
      color: "sky",
    },
    draws: ["frame", "band", "code", "body", "name", "line"],
  },
  "one whose name nobody wrote down": {
    props: { code: "PHYS 1500", line: "1 file", color: "teal" },
    draws: ["frame", "band", "code", "body", "line"],
  },
  "one at the top of its own page": {
    props: {
      code: "MGMT 3300",
      name: "Organizational Behavior",
      line: "Professor Hale · 2 files",
      color: "coral",
      open: true,
    },
    draws: ["frame", "band", "code", "body", "name", "line"],
  },
};
