import { look } from "../look/look";

/**
 * A few short choices side by side: a rounded track on the one control fill
 * with no outline (#8315), and the one that is held a step lighter. Never in
 * the chapter's color: a view is not a selection of a thing (#6445).
 */
export const segmentsLook = look({
  name: "segments",
  variants: {
    size: ["small", "large"],
    held: ["plain", "ok", "warn"],
    off: ["off"],
    waits: ["waits"],
    hover: ["rest"],
    press: ["rest"],
  },
  parts: {
    // As tall as a button or a field of its size, so the three line up side by
    // side (#6706). The segments fill what its padding leaves.
    track: {
      base: {
        maxWidth: "full",
        height: "control",
        flexDirection: "row",
        paddingVertical: 0.5,
        paddingLeft: 0.5,
        paddingRight: 0.5,
        borderRadius: "button",
        backgroundColor: "fillControl",
      },
      when: {
        size: {
          small: { height: "controlSmall" },
          large: { height: "controlLarge" },
        },
      },
    },
    segment: {
      base: {
        flexShrink: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        paddingLeft: 1.5,
        paddingRight: 1.5,
        borderRadius: "button",
        color: "textMuted",
      },
      when: {
        held: {
          plain: { backgroundColor: "fillThumb", color: "text" },
          ok: { backgroundColor: "okWash", color: "ok" },
          warn: { backgroundColor: "warnWash", color: "warn" },
        },
        off: { off: { color: "textOff" } },
        hover: { rest: { color: "text" } },
        press: { rest: { backgroundColor: "fillHover" } },
      },
    },
    // The rest of the room beside the words, which gives way before they do
    // where four answers meet a small phone.
    pad: {
      base: { width: 2, flexShrink: 1 },
      when: { size: { small: { width: 1.5 } } },
    },
    // In the color of its segment, and never wider than it: a channel's long
    // name ends in "…" instead of running into the next answer.
    words: {
      base: { text: "label", textWeight: "semibold", maxWidth: "full" },
      when: { size: { small: { text: "meta", textWeight: "semibold" } } },
    },
    count: {
      base: { text: "label", textWeight: "semibold", paddingLeft: 1.5 },
      when: {
        size: { small: { text: "meta", textWeight: "semibold" } },
        waits: { waits: { color: "warn" } },
      },
    },
  },
});
export type SegmentsLook = typeof segmentsLook;
