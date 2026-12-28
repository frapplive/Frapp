import { look } from "../look/look";

/** A day and a time side by side, the time under the day where both don't fit. */
export const dayAndTimeLook = look({
  name: "day-and-time",
  variants: {},
  parts: {
    frame: { base: { flexDirection: "row", flexWrap: "wrap", gap: 3 } },
  },
});
export type DayAndTimeLook = typeof dayAndTimeLook;
