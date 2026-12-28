import { look } from "../look/look";

/** What floats over the page that is open: a menu, a popover, a short list. */
export const floatLook = look({
  name: "float",
  variants: {
    // Under a finger its rows are rounder, and it goes round them.
    by: ["touch"],
    holds: ["rows"],
    casts: ["page"],
  },
  parts: {
    panel: {
      base: {
        borderRadius: "group",
        borderWidth: "line",
        borderColor: "lineStrong",
        backgroundColor: "float",
      },
      when: {
        by: { touch: { borderRadius: "pane" } },
        holds: {
          rows: { paddingVertical: 1.5, paddingLeft: 1.5, paddingRight: 1.5 },
        },
        // Not over the dark round a thing held down, where it would fall on
        // the thing.
        casts: { page: { shadow: "lift.onPage" } },
      },
    },
  },
});
export type FloatLook = typeof floatLook;
