import { look } from "../look/look";

/** Times to meet, each with what was said to it and the reader's own answer. */
export const timeAnswersLook = look({
  name: "time-answers",
  variants: {
    after: ["another"],
    hover: ["fill"],
    press: ["fill"],
  },
  parts: {
    /** What they are, beside the answers' headings. */
    head: {
      base: { flexDirection: "row", alignItems: "flex-end", gap: 2.5 },
    },
    facts: { base: { flex: 1, text: "meta", color: "textMuted" } },
    /** The three answers' columns, the same under their headings and in a row. */
    answers: { base: { flexDirection: "row", gap: 2 } },
    /** Centered over its button, and wider than it ("If needed"). */
    heading: { base: { width: "controlSmall", alignItems: "center" } },
    headingWords: {
      base: { text: "caption", textWeight: "regular", color: "textMuted" },
    },
    all: { base: { marginTop: 1.5 } },
    row: {
      base: { paddingVertical: 1 },
      when: {
        after: { another: { borderTopWidth: "hair", borderColor: "line" } },
      },
    },
    line: { base: { flexDirection: "row", alignItems: "center", gap: 1 } },
    /**
     * Pulled out by its own padding, so the day lines up with the card's title
     * while a press has room to show.
     */
    time: {
      base: {
        flex: 1,
        paddingVertical: 1,
        paddingLeft: 2,
        paddingRight: 1,
        borderRadius: "chip",
      },
      when: {
        hover: { fill: { backgroundColor: "fillHover" } },
        press: { fill: { backgroundColor: "fillActive" } },
      },
    },
    day: { base: { text: "label", textWeight: "semibold", color: "text" } },
    counts: { base: { text: "meta", color: "textMuted" } },
    /** The time itself, among its counts. */
    clock: { base: { text: "meta", color: "text" } },
    bar: { base: { marginTop: 1 } },
    answer: {
      base: { borderRadius: "full" },
      when: {
        hover: { fill: { backgroundColor: "fillHover" } },
        press: { fill: { backgroundColor: "fillActive" } },
      },
    },
    /** Who said what, once the time is opened. */
    said: { base: { gap: 1, paddingTop: 1, paddingBottom: 1.5 } },
    names: { base: { text: "meta", color: "textMuted" } },
    lead: {
      base: { text: "meta", textWeight: "semibold", color: "textMuted" },
    },
    make: { base: { alignSelf: "flex-start", marginTop: 1 } },
    foot: {
      base: { paddingTop: 2, borderTopWidth: "hair", borderColor: "line" },
    },
    footWords: { base: { text: "meta", color: "textMuted" } },
  },
});
export type TimeAnswersLook = typeof timeAnswersLook;
