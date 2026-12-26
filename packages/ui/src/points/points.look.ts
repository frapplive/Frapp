import { look } from "../look/look";

/** What happened, in a few lines on the page itself: a dot, then the words. */
export const pointsLook = look({
  name: "points",
  variants: {},
  parts: {
    frame: { base: { width: "full", gap: 2 } },
    point: { base: { width: "full", flexDirection: "row", gap: 2.5 } },
    // About a line of the words tall, so the dot is level with the first.
    mark: { base: { height: 6, justifyContent: "center" } },
    dot: {
      base: {
        width: 1,
        height: 1,
        borderRadius: "full",
        backgroundColor: "textMuted",
      },
    },
    said: { base: { flex: 1 } },
    words: { base: { text: "answer", color: "text" } },
  },
});
export type PointsLook = typeof pointsLook;
