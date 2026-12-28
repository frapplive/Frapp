import { look } from "../look/look";

/**
 * A thread under the row it belongs to, joined to it by a line that drops from
 * that row's mark, curves in, and carries on down to the next.
 */
export const threadRowLook = look({
  name: "thread-row",
  variants: {
    by: ["touch"],
    /** What the line drops from: a channel's mark, or a person's face. */
    from: ["face", "channelByTouch", "faceByTouch"],
    is: ["unread", "muted", "current", "held"],
    hover: ["fill"],
    press: ["fill"],
  },
  parts: {
    frame: {
      base: {
        width: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 2.5,
        minHeight: "navRowDense",
        paddingLeft: 10,
        paddingRight: 3,
        borderRadius: "control",
      },
      when: {
        by: {
          touch: {
            gap: 3,
            minHeight: "rowCompact",
            paddingRight: "controlInset",
          },
        },
        from: {
          face: { paddingLeft: 12 },
          channelByTouch: { paddingLeft: 12 },
          faceByTouch: { paddingLeft: 14 },
        },
        is: {
          current: { backgroundColor: "accent.subtleBg" },
          held: { backgroundColor: "held" },
        },
        hover: { fill: { backgroundColor: "fillHover" } },
        press: { fill: { backgroundColor: "fillHover" } },
      },
    },
    /** From the row above to this one's middle, then in. */
    elbow: {
      base: {
        position: "absolute",
        top: 0,
        left: 5,
        width: 3,
        height: "half",
        borderLeftWidth: "line",
        borderBottomWidth: "line",
        borderBottomLeftRadius: "chip",
        borderColor: "lineStrong",
      },
      when: {
        by: { touch: { width: 4 } },
        from: {
          face: { left: 7 },
          channelByTouch: { left: 6 },
          faceByTouch: { left: 8 },
        },
      },
    },
    /** On down to the next. */
    trunk: {
      base: {
        position: "absolute",
        bottom: 0,
        left: 5,
        height: "half",
        borderLeftWidth: "line",
        borderColor: "lineStrong",
      },
      when: {
        from: {
          face: { left: 7 },
          channelByTouch: { left: 6 },
          faceByTouch: { left: 8 },
        },
      },
    },
    title: {
      base: {
        flex: 1,
        text: "label",
        textWeight: "regular",
        color: "textMuted",
      },
      when: {
        by: { touch: { text: "body", textWeight: "regular" } },
        is: {
          unread: { textWeight: "bold", color: "text" },
          muted: { color: "textFaint" },
          current: { textWeight: "semibold", color: "accent.text" },
          held: { color: "text" },
        },
      },
    },
  },
});
export type ThreadRowLook = typeof threadRowLook;
