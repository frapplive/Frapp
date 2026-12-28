import { look } from "../look/look";

/**
 * A card over the house, a line for each thing it could be: chapters, schools,
 * councils, and the invites waiting.
 */
export const findCardLook = look({
  name: "find-card",
  variants: {
    by: ["touch"],
    /** Lifted off what it lies over. */
    over: ["house"],
    is: ["lit"],
    /** A hairline over it. */
    line: ["ruled"],
    /** A line that is no press itself, with a button at its end. */
    end: ["button"],
    hover: ["row"],
    press: ["row", "touch"],
  },
  parts: {
    card: {
      base: {
        flexShrink: 1,
        overflow: "hidden",
        borderRadius: "bubble",
        borderWidth: "line",
        borderColor: "lineStrong",
        backgroundColor: "raised",
      },
      when: { over: { house: { shadow: "float" } } },
    },
    row: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        minHeight: "composer",
        paddingVertical: 2.5,
        paddingLeft: 3.5,
        paddingRight: 3.5,
      },
      when: {
        by: { touch: { minHeight: "rowLarge" } },
        is: { lit: { backgroundColor: "fillActive" } },
        line: { ruled: { borderTopWidth: "line", borderColor: "line" } },
        end: { button: { paddingRight: 2 } },
        hover: { row: { backgroundColor: "fillHover" } },
        press: {
          row: { backgroundColor: "fillActive" },
          touch: { backgroundColor: "held" },
        },
      },
    },
    words: { base: { flex: 1 } },
    title: { base: { text: "body", textWeight: "semibold", color: "text" } },
    detail: { base: { text: "meta", color: "textMuted" } },
    status: { base: { text: "meta", color: "textFaint" } },
    // Adding what was typed, in one line.
    add: {
      base: { flex: 1, text: "body", textWeight: "medium", color: "text" },
    },
    symbol: { base: { color: "textMuted" } },
    pill: {
      base: {
        paddingVertical: 1.5,
        paddingLeft: 3.5,
        paddingRight: 3.5,
        borderRadius: "full",
        backgroundColor: "mainButton",
      },
    },
    pillWords: {
      base: { text: "meta", textWeight: "bold", color: "onMainButton" },
    },
  },
});
export type FindCardLook = typeof findCardLook;
