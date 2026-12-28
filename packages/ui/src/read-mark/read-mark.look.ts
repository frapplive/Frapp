import { look } from "../look/look";

/**
 * Whether the reader's last direct message was read (R6DMs). The chapter's
 * own color once it was.
 */
export const readMarkLook = look({
  name: "read-mark",
  variants: { status: ["sent", "read"] },
  parts: {
    line: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 1,
        marginTop: 1,
      },
    },
    mark: {
      base: { color: "textFaint" },
      when: { status: { read: { color: "accent.text" } } },
    },
    words: { base: { text: "meta", color: "textMuted" } },
  },
});
export type ReadMarkLook = typeof readMarkLook;
