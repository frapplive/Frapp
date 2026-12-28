import { look } from "../look/look";

/** One pin in a conversation's list of them: the message, whole, on a card. */
export const pinnedMessageLook = look({
  name: "pinned-message",
  variants: { hover: ["fill"], press: ["down"] },
  parts: {
    frame: {
      base: {
        borderRadius: "group",
        borderWidth: "hair",
        borderColor: "line",
        backgroundColor: "raised",
        paddingTop: 2,
        paddingBottom: 3,
        paddingLeft: 3,
        paddingRight: 3,
      },
      when: {
        hover: { fill: { backgroundColor: "fillHover" } },
        press: { down: { backgroundColor: "fillActive" } },
      },
    },
    head: { base: { flexDirection: "row", alignItems: "center", gap: 2 } },
    /** The name gives way before the day it was written does. */
    sent: {
      base: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
      },
    },
    author: {
      base: {
        flexShrink: 1,
        text: "label",
        textWeight: "semibold",
        color: "text",
      },
    },
    words: { base: { gap: 1, paddingTop: 1 } },
    foot: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 1.5,
        paddingTop: 2,
        color: "textMuted",
      },
    },
    by: { base: { flexShrink: 1, text: "small", color: "textMuted" } },
  },
});
export type PinnedMessageLook = typeof pinnedMessageLook;
