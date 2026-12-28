import { look } from "../look/look";

/**
 * The words of two records side by side. The rows and columns are each
 * drawing's own: a real table on web, rows under fixed heads on the phone.
 */
export const compareTableLook = look({
  name: "compare-table",
  variants: {
    /** Nothing here, or what merging leaves behind. */
    value: ["none", "dropped"],
  },
  parts: {
    name: { base: { text: "label", textWeight: "semibold", color: "text" } },
    /** Since when, or how many more there are. */
    line: { base: { text: "meta", color: "textMuted" } },
    label: { base: { text: "meta", color: "textMuted" } },
    value: {
      base: { text: "label", color: "text" },
      when: {
        value: {
          none: { color: "textFaint" },
          dropped: { color: "textFaint", textDecorationLine: "line-through" },
        },
      },
    },
  },
});
export type CompareTableLook = typeof compareTableLook;
