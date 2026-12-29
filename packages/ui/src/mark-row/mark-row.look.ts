import { look } from "../look/look";

/** Chapters by their marks, side by side, and how many more there are. */
export const markRowLook = look({
  name: "mark-row",
  variants: { size: ["wide"] },
  parts: {
    frame: {
      base: { flexDirection: "row", alignItems: "center", gap: 1 },
      when: { size: { wide: { gap: 1.5 } } },
    },
    more: { base: { text: "meta", color: "textMuted" } },
  },
});
export type MarkRowLook = typeof markRowLook;
