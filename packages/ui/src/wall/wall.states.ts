import type { wallLook } from "./wall.look";
import type { WallDayProps } from "./wall.model";

type Part = keyof typeof wallLook.parts;

/**
 * Every state a day on the wall can be in, and the parts either drawing must
 * show in it, in order. Written out, not worked out from the model.
 */
export const wallDayStates: Record<
  string,
  { props: WallDayProps; draws: Part[] }
> = {
  "nothing on it": {
    props: { number: "7", dots: [] },
    draws: ["day", "number", "digits", "dots"],
  },
  "three things on it": {
    props: { number: "25", dots: ["pink", "sky", "teal"] },
    draws: ["day", "number", "digits", "dots", "dot", "dot", "dot"],
  },
  "today, and picked": {
    props: { number: "24", dots: ["amber"], today: true, picked: true },
    draws: [
      ...(["day", "number", "ring", "ringLine"] as const),
      ...(["digits", "dots", "dot"] as const),
    ],
  },
  "in the week before the month": {
    props: { number: "30", dots: ["plain"], outside: true },
    draws: ["day", "number", "digits", "dots", "dot"],
  },
};
