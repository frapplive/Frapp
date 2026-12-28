import { look } from "../look/look";

/** A list's last row: a plus, and the line its next row is typed on. */
export const addLineLook = look({
  name: "add-line",
  variants: {
    by: ["touch"],
    /** Its plus is under the titles of a list with grips. */
    under: ["grips"],
    now: ["held"],
  },
  parts: {
    frame: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        minHeight: "row",
        paddingLeft: "controlInset",
        paddingRight: "controlInset",
      },
      when: { under: { grips: { paddingLeft: 8 } } },
    },
    symbol: { base: { color: "textMuted" } },
    field: {
      base: { flex: 1, paddingVertical: 2, typed: "body", color: "text" },
      when: {
        // The row's whole height answers a touch.
        by: {
          touch: {
            typed: "bodyLarge",
            alignSelf: "stretch",
            paddingVertical: 0,
          },
        },
        now: { held: { opacity: "disabled" } },
      },
    },
  },
});
export type AddLineLook = typeof addLineLook;
