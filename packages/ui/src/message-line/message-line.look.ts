import { look } from "../look/look";

/**
 * One quiet line under a message that says one thing about it, and the few
 * words that do something about it: what couldn't be sent, an offer, a hint.
 */
export const messageLineLook = look({
  name: "message-line",
  variants: {
    side: ["own"],
    ink: ["bad"],
    symbol: ["good"],
    tone: ["danger"],
    off: ["yes"],
    hover: ["line"],
    press: ["down"],
  },
  parts: {
    row: {
      base: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 3,
        marginTop: 1,
      },
      when: { side: { own: { justifyContent: "flex-end" } } },
    },
    /** The symbol and the words, which wrap as one. */
    said: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 1.5,
        flexShrink: 1,
        color: "textMuted",
      },
      when: { symbol: { good: { color: "ok" } } },
    },
    words: {
      base: { flexShrink: 1, text: "meta", color: "textMuted" },
      when: { ink: { bad: { textWeight: "semibold", color: "bad" } } },
    },
    action: {
      base: { flexShrink: 1, borderRadius: "chip", color: "text" },
      when: {
        tone: { danger: { color: "bad" } },
        off: { yes: { color: "textMuted" } },
        hover: { line: { textDecorationLine: "underline" } },
        press: { down: { opacity: "pressed" } },
      },
    },
    // In the color of the press it is.
    label: {
      base: { flexShrink: 1, text: "meta", textWeight: "semibold" },
    },
  },
});
export type MessageLineLook = typeof messageLineLook;
