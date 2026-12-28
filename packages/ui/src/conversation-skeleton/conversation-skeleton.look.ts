import { look } from "../look/look";

/** The bars a message's row holds while its conversation loads. */
export const conversationSkeletonLook = look({
  name: "conversation-skeleton",
  variants: {},
  parts: {
    /** The name's line, and under it one bar for each line of words. */
    words: { base: { flex: 1, gap: 2, paddingTop: 1 } },
    /** Compact's name leads its one line of words. */
    leads: {
      base: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        height: 6,
      },
    },
    time: {
      base: {
        width: 8,
        height: 2,
        borderRadius: "bar",
        backgroundColor: "fillActive",
      },
    },
    name: { base: { width: "quarter" } },
    line: { base: { flex: 1 } },
  },
});
export type ConversationSkeletonLook = typeof conversationSkeletonLook;
