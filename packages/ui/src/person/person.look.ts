import { look } from "../look/look";

/** A person as their face with their name under it, one of a row of them. */
export const personLook = look({
  name: "person",
  variants: {},
  parts: {
    frame: { base: { width: "person", alignItems: "center", gap: 1.5 } },
    words: { base: { width: "full", alignItems: "center" } },
    name: {
      base: {
        text: "label",
        textWeight: "semibold",
        textAlign: "center",
        color: "text",
      },
    },
    line: {
      base: { text: "meta", textAlign: "center", color: "textMuted" },
    },
    note: {
      base: { text: "meta", textAlign: "center", color: "textFaint" },
    },
  },
});
export type PersonLook = typeof personLook;
