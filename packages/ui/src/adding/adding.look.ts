import { look } from "../look/look";

/** The last line of a list being written: a plus, and what it adds. */
export const addingLook = look({
  name: "adding",
  variants: {},
  parts: {
    frame: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 2.5,
        minHeight: "touch",
      },
    },
    words: { base: { text: "bodyLarge", color: "textMuted", flexShrink: 1 } },
  },
});
export type AddingLook = typeof addingLook;
