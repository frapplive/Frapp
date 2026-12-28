import { look } from "../look/look";

/**
 * Who is typing, as a message on its way: their face where a sender's stands,
 * three dots in a pill, and their names.
 */
export const typingRowLook = look({
  name: "typing-row",
  variants: {},
  parts: {
    row: { base: { flexDirection: "row", alignItems: "center" } },
    pill: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 1,
        height: "chip",
        paddingLeft: 2.5,
        paddingRight: 2.5,
        borderRadius: "full",
        borderWidth: "hair",
        borderColor: "line",
        backgroundColor: "raised",
      },
    },
    dot: {
      base: {
        width: "typingDot",
        height: "typingDot",
        borderRadius: "full",
        backgroundColor: "textMuted",
      },
    },
    words: { base: { flexShrink: 1, text: "meta", color: "textMuted" } },
    name: { base: { text: "meta", textWeight: "semibold", color: "text" } },
  },
});
export type TypingRowLook = typeof typingRowLook;
