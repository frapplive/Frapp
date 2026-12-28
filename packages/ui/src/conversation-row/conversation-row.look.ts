import { look } from "../look/look";

/**
 * A direct conversation in the list of them: its face, its name, and under
 * the name the read check and the last thing said. Not `Row`, whose second
 * line holds words alone.
 */
export const conversationRowLook = look({
  name: "conversation-row",
  variants: {
    /** The phone's fills its list's card from edge to edge. */
    by: ["pointer", "touch"],
    at: ["current"],
    is: ["unread"],
    hover: ["fill"],
    press: ["fill"],
  },
  parts: {
    frame: {
      base: {
        width: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        minHeight: "rowLarge",
      },
      when: {
        by: {
          pointer: {
            paddingLeft: 2.5,
            paddingRight: 2.5,
            borderRadius: "control",
          },
          touch: {
            paddingVertical: 1.5,
            paddingLeft: "controlInset",
            paddingRight: "controlInset",
          },
        },
        at: { current: { backgroundColor: "fillActive" } },
        hover: { fill: { backgroundColor: "fillHover" } },
        press: { fill: { backgroundColor: "fillHover" } },
      },
    },
    main: { base: { flex: 1 }, when: { by: { touch: { gap: 0.5 } } } },
    title: {
      base: { text: "label", textWeight: "regular", color: "text" },
      when: {
        by: { touch: { text: "bodyLarge", textWeight: "regular" } },
        is: { unread: { textWeight: "semibold" } },
      },
    },
    line: { base: { flexDirection: "row", alignItems: "center", gap: 1.5 } },
    last: {
      base: { flexShrink: 1, text: "meta", color: "textMuted" },
      when: { is: { unread: { color: "text" } } },
    },
  },
});
export type ConversationRowLook = typeof conversationRowLook;
