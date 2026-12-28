import { look } from "../look/look";

/** A list's row: what leads it, a title, one line under it, and its end. */
export const rowLook = look({
  name: "row",
  variants: {
    // Under a finger: words the size the phone reads in.
    by: ["touch"],
    size: ["large", "compact"],
    // With no group's box round it: on the screen, or in something that floats.
    stands: ["bare", "float"],
    // A list that marks what is new.
    emphasis: ["unread", "read"],
    danger: ["title"],
    tone: ["warn", "bad"],
    // Its line is a standing, said beside its symbol.
    standing: ["meta"],
    // What it is about is open beside it, or picked.
    current: ["row"],
    hover: ["row"],
    press: ["row"],
    open: ["row"],
  },
  parts: {
    row: {
      base: { flexDirection: "row", minHeight: "row" },
      when: {
        size: {
          large: { minHeight: "rowLarge" },
          compact: { minHeight: "rowCompact" },
        },
        stands: {
          bare: { borderRadius: "control", overflow: "hidden" },
          float: { borderRadius: "tile" },
        },
        current: { row: { backgroundColor: "held" } },
        hover: { row: { backgroundColor: "fillHover" } },
        press: { row: { backgroundColor: "fillActive" } },
        open: { row: { backgroundColor: "fillActive" } },
      },
    },
    title: {
      base: { text: "body", textWeight: "semibold", color: "text" },
      when: {
        by: { touch: { text: "bodyLarge", textWeight: "semibold" } },
        emphasis: {
          unread: { textWeight: "bold" },
          read: { textWeight: "regular", color: "textMuted" },
        },
        danger: { title: { color: "bad" } },
      },
    },
    meta: {
      base: { text: "meta", color: "textMuted" },
      when: {
        tone: { warn: { color: "warn" }, bad: { color: "bad" } },
        standing: { meta: { textWeight: "semibold" } },
      },
    },
    detail: { base: { text: "meta", color: "textMuted" } },
    /** What its thing is set to, in a word at its end. */
    value: {
      base: { text: "label", color: "textMuted" },
      when: { by: { touch: { text: "body" } } },
    },
    /** That a press opens a page, or more under it. */
    arrow: { base: { color: "textFaint" } },
  },
});
export type RowLook = typeof rowLook;
