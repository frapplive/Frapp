import { look } from "../look/look";

/** The last line of a list being written: a plus, and what it adds. */
export const addingLook = look({
  name: "adding",
  variants: { hover: ["over"], press: ["down"] },
  parts: {
    frame: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 2.5,
        minHeight: "touch",
      },
    },
    /** The press all of it is, as wide as what it says. */
    press: {
      base: {
        alignSelf: "flex-start",
        paddingRight: 3,
        borderRadius: "control",
      },
      when: {
        hover: { over: { opacity: "over" } },
        press: { down: { opacity: "pressed" } },
      },
    },
    words: { base: { text: "bodyLarge", color: "textMuted", flexShrink: 1 } },
  },
});
export type AddingLook = typeof addingLook;
