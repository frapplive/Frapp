import type { boxLook } from "./box.look";
import type { BoxProps } from "./box.model";

type Part = keyof typeof boxLook.parts;

/** Every state a box can be in, and the parts either drawing must show in it. */
export const boxStates: Record<string, { props: BoxProps; draws: Part[] }> = {
  "one to tick": { props: { state: "open" }, draws: ["frame", "line"] },
  "one just ticked": {
    props: { state: "done" },
    draws: ["frame", "line", "tick"],
  },
  "one nobody has yet": { props: { state: "free" }, draws: ["frame", "line"] },
  "one ticked on dark paper": {
    props: { state: "done", on: "dark" },
    draws: ["frame", "line", "tick"],
  },
  "one in a sidebar": {
    props: { state: "open", size: "small" },
    draws: ["frame", "line"],
  },
};
