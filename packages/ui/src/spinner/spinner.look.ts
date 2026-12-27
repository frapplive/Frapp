import { look } from "../look/look";

/** A small turning ring: a thing on its way. */
export const spinnerLook = look({
  name: "spinner",
  variants: {},
  parts: {
    frame: { base: { width: "icon", height: "icon" } },
    track: { base: { stroke: "textOff" } },
    turning: { base: { stroke: "text" } },
  },
});
export type SpinnerLook = typeof spinnerLook;
