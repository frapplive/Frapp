import { look } from "../look/look";

/** What stands where words would be written, when none can be. */
export const heldLineLook = look({
  name: "held-line",
  variants: { why: ["closed", "held"] },
  parts: {
    row: {
      base: { flex: 1, flexDirection: "row", alignItems: "center", gap: 2 },
    },
    words: {
      base: { flex: 1, text: "body", color: "textMuted" },
      when: { why: { held: { textWeight: "semibold", color: "text" } } },
    },
    left: { base: { text: "body", color: "textMuted" } },
  },
});
export type HeldLineLook = typeof heldLineLook;
