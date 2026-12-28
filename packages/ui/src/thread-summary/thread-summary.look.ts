import { look } from "../look/look";

/** The thread a message started, under it: who answered, how many, how lately. */
export const threadSummaryLook = look({
  name: "thread-summary",
  variants: { side: ["own"], hover: ["fill"], press: ["fill"] },
  parts: {
    frame: {
      base: {
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        height: "controlSmall",
        maxWidth: "full",
        marginTop: 1.5,
        paddingLeft: 1,
        paddingRight: 3,
        borderRadius: "button",
        borderWidth: "hair",
        borderColor: "line",
        backgroundColor: "fillHover",
      },
      when: {
        side: { own: { alignSelf: "flex-end" } },
        hover: { fill: { backgroundColor: "fillActive" } },
        press: { fill: { backgroundColor: "fillActive" } },
      },
    },
    words: { base: { flexShrink: 1, text: "meta", color: "textMuted" } },
    count: {
      base: { text: "meta", textWeight: "semibold", color: "accent.text" },
    },
  },
});
export type ThreadSummaryLook = typeof threadSummaryLook;
