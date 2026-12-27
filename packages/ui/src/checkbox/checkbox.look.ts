import { look } from "../look/look";

export const checkboxLook = look({
  name: "checkbox",
  variants: {
    /** The mark by the first line of its words, or in the middle of a row. */
    at: ["line", "row"],
    /** The words of something done with. */
    ink: ["quiet"],
  },
  parts: {
    frame: {
      base: { flexDirection: "row", gap: 3, flexShrink: 1 },
      when: {
        at: {
          line: { alignItems: "flex-start" },
          row: { alignItems: "center" },
        },
      },
    },
    words: {
      base: { flexShrink: 1, text: "body", color: "text" },
      when: { ink: { quiet: { color: "textMuted" } } },
    },
  },
});
export type CheckboxLook = typeof checkboxLook;
