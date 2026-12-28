import { look } from "../look/look";

/** Rows on one edged surface: raised on a pane of web's, a pane on the phone. */
export const groupLook = look({
  name: "group",
  variants: {
    by: ["touch"],
    as: ["label"],
    tone: ["bad"],
  },
  parts: {
    group: {
      base: {
        overflow: "hidden",
        borderWidth: "line",
        borderColor: "line",
        borderRadius: "group",
        backgroundColor: "raised",
      },
      when: {
        by: { touch: { borderRadius: "pane", backgroundColor: "pane" } },
      },
    },
    /** Between two rows. */
    rule: { base: { borderTopWidth: "hair", borderColor: "line" } },
    /** A short line under it: what a setting does, or what failed. */
    note: {
      base: { marginTop: 1, text: "meta", color: "textMuted" },
      when: {
        as: { label: { text: "label" } },
        tone: { bad: { color: "bad" } },
      },
    },
  },
});
export type GroupLook = typeof groupLook;
