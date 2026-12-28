import { look } from "../look/look";

/** Its fill under the finger, and on the one row the list points at. */
const FILL = { backgroundColor: "fillActive" } as const;

/** A row of what floats: a menu's, a picker's, a list under a field. */
export const menuRowLook = look({
  name: "menu-row",
  variants: {
    // Under a finger: as tall as a touch, in words the size of the page's.
    by: ["touch"],
    // As wide as a sheet, and as tall as the other rows in one.
    tall: ["sheet"],
    // Quiet: behind the reader, as a task that is done.
    tone: ["danger", "off", "quiet"],
    // The name of the list that took the rows' place, leading back.
    head: ["back"],
    // A count that asks for something.
    ask: ["warn"],
    // Ticked in a list that stays open: filled until it is unticked.
    picked: ["row"],
    hover: ["row"],
    lit: ["row"],
    press: ["row", "tile"],
    open: ["row"],
  },
  parts: {
    row: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 2.5,
        minHeight: "menuRow",
        paddingVertical: 1.5,
        paddingLeft: 2.5,
        paddingRight: 2.5,
        borderRadius: "tile",
        color: "text",
      },
      when: {
        by: {
          touch: {
            gap: 3.5,
            minHeight: "controlLarge",
            paddingLeft: 3.5,
            paddingRight: 3.5,
            borderRadius: "group",
          },
        },
        tall: { sheet: { minHeight: "row" } },
        tone: {
          danger: { color: "bad" },
          off: { color: "textOff" },
          quiet: { color: "textMuted" },
        },
        picked: { row: FILL },
        hover: { row: FILL },
        lit: { row: FILL },
        press: { row: FILL },
        open: { row: FILL },
      },
    },
    // Quieter than the words, but for a row that is red or off.
    symbol: {
      base: {
        minWidth: "icon",
        height: "icon",
        alignItems: "center",
        justifyContent: "center",
        color: "textMuted",
      },
      when: {
        tone: { danger: { color: "bad" }, off: { color: "textOff" } },
      },
    },
    // Grows and shrinks from its own width, so a menu can size to its rows.
    words: { base: { flexGrow: 1, flexShrink: 1 } },
    // In the color of its row.
    label: {
      base: { text: "label", textWeight: "medium" },
      when: {
        by: { touch: { text: "bodyLarge", textWeight: "medium" } },
        head: { back: { textWeight: "semibold" } },
      },
    },
    detail: {
      base: { text: "small", color: "textMuted" },
      when: { by: { touch: { text: "meta" } } },
    },
    // How many it holds.
    count: {
      base: { text: "label", textWeight: "medium", color: "textMuted" },
      when: {
        by: { touch: { text: "bodyLarge", textWeight: "medium" } },
        ask: { warn: { color: "warn" } },
      },
    },
    // Where its check would be, in a list whose counts line up.
    room: { base: { width: "iconSmall" } },
    // At the row's end: the day it lasts until.
    hint: {
      base: { text: "small", color: "textMuted" },
      when: { by: { touch: { text: "meta" } } },
    },
    // At its end, before any words there: its day has passed.
    late: { base: { color: "bad" } },
    // Or what tells its name apart: a title, who has it, a day. It gives way.
    after: {
      base: { maxWidth: "half", text: "small", color: "textMuted" },
      when: { by: { touch: { text: "meta" } } },
    },
    // And its arrow: to a list of its own, or somewhere else.
    end: { base: { color: "textMuted" } },
    // Between two groups of rows.
    line: { base: { paddingVertical: 1.5, paddingLeft: 1, paddingRight: 1 } },
    rule: { base: { borderTopWidth: "hair", borderColor: "line" } },
    // Over a run of rows, saying what they are.
    heading: {
      base: {
        text: "meta",
        textWeight: "semibold",
        color: "textMuted",
        paddingTop: 1,
        paddingBottom: 1.5,
        paddingLeft: 2.5,
        paddingRight: 2.5,
      },
      when: { by: { touch: { paddingLeft: 3.5, paddingRight: 3.5 } } },
    },
    // The few done most, side by side at a touch menu's head.
    tiles: { base: { flexDirection: "row", gap: 1 } },
    tile: {
      base: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        gap: 1,
        minHeight: "rowLarge",
        borderRadius: "group",
        backgroundColor: "fillHover",
        color: "text",
      },
      when: {
        tone: { danger: { color: "bad" }, off: { color: "textOff" } },
        press: { tile: FILL },
      },
    },
    tileWord: { base: { text: "meta", textWeight: "semibold" } },
  },
});
export type MenuRowLook = typeof menuRowLook;
