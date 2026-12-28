import { look } from "../look/look";

/**
 * A reply's quote of the message it answers: one line over the reply, joined
 * to it by an elbow, or in the bubbles' layout a faint bubble of its own.
 */
export const replyQuoteLook = look({
  name: "reply-quote",
  variants: {
    as: ["line", "bubble"],
    // Words about the message in place of its own. Faint ink measures under
    // 4.5:1 on the wash the phone draws a conversation on.
    quiet: ["pane", "wash"],
    hover: ["text"],
    press: ["down"],
  },
  parts: {
    frame: {
      base: { maxWidth: "full" },
      when: { as: { line: { height: "icon", justifyContent: "center" } } },
    },
    /** From the reply's face up into the quote. */
    elbow: {
      base: {
        position: "absolute",
        borderTopWidth: "pen",
        borderLeftWidth: "pen",
        borderTopLeftRadius: "mark",
        borderColor: "replyLine",
      },
    },
    quote: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "flex-start",
        gap: 1.5,
        maxWidth: "full",
        color: "textMuted",
      },
      when: {
        as: {
          line: { minHeight: "icon" },
          bubble: {
            paddingVertical: 0.5,
            paddingLeft: 2.5,
            paddingRight: 2.5,
            borderWidth: "hair",
            borderColor: "line",
            borderRadius: "group",
            backgroundColor: "replyFill",
          },
        },
        hover: { text: { color: "text" } },
        press: { down: { opacity: "pressed" } },
      },
    },
    /** A long name keeps at most half, so the words always show. */
    name: {
      base: {
        maxWidth: "half",
        text: "meta",
        textWeight: "semibold",
        color: "text",
      },
    },
    line: {
      base: { flexShrink: 1, text: "meta" },
      // An italic's last letter leans past its box: room, so a line cut short
      // doesn't clip it.
      when: {
        quiet: {
          pane: { paddingRight: 0.5, color: "textFaint" },
          wash: { paddingRight: 0.5, color: "textMuted" },
        },
      },
    },
  },
});
export type ReplyQuoteLook = typeof replyQuoteLook;
