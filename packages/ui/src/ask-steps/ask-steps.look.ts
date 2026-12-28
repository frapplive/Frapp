import { look } from "../look/look";

/**
 * What Frapp is doing, over its answer: its words in gold while it works, then
 * how long it thought. One line tall throughout, so nothing under it moves.
 */
export const askStepsLook = look({
  name: "ask-steps",
  variants: {
    now: ["thinking"],
    hover: ["words"],
    press: ["fade"],
  },
  parts: {
    line: {
      base: {
        alignSelf: "flex-start",
        maxWidth: "full",
        height: 7,
        flexDirection: "row",
        alignItems: "center",
        gap: 1,
        color: "textMuted",
      },
      when: {
        now: { thinking: { gap: 2.5, color: "houseGold" } },
        hover: { words: { color: "text" } },
        press: { fade: { opacity: "pressed" } },
      },
    },
    words: {
      base: { flexShrink: 1, text: "body" },
      when: {
        now: { thinking: { text: "bodyLarge", textWeight: "medium" } },
      },
    },
    steps: { base: { paddingTop: 2 } },
    symbol: { base: { color: "textMuted" } },
  },
});
export type AskStepsLook = typeof askStepsLook;
