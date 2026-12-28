import { look } from "../look/look";

/**
 * The row a message is drawn in: the room over it, its lead's gutter (a face,
 * or Compact's time) and the space to its words, and what marks it. The phone
 * has a smaller face and one space for every density.
 */
export const messageFrameLook = look({
  name: "message-frame",
  variants: {
    density: ["cozy", "compact", "bubbles"],
    // Where it stands: the first of a run, one of a bubbles' stack, or a line
    // that is no message (`quiet`). `roomy` is Cozy's first beside a pointer.
    space: ["start", "roomy", "compact", "bubbles", "stacked", "quiet"],
    // A bar takes its width from the inset, so nothing in the row moves.
    edge: ["pointer", "pointerBar", "touch", "touchBar"],
    fill: ["held", "jump"],
    hover: ["row"],
  },
  parts: {
    row: {
      base: { flexDirection: "row", paddingVertical: 0.5 },
      when: {
        density: {
          cozy: { gap: 3.5 },
          compact: { gap: 2 },
          bubbles: { gap: 2.5 },
        },
        space: {
          start: { marginTop: 2 },
          roomy: { marginTop: 2, paddingVertical: 1.5 },
          compact: { marginTop: 1 },
          // A bubble is its own padding.
          bubbles: { marginTop: 4, paddingVertical: 0 },
          stacked: { marginTop: 0.5, paddingVertical: 0 },
          quiet: { paddingVertical: 1 },
        },
        edge: {
          pointer: {
            paddingLeft: 2.5,
            paddingRight: 2.5,
            borderRadius: "control",
          },
          pointerBar: {
            paddingLeft: 2,
            paddingRight: 2.5,
            borderRadius: "control",
            borderLeftWidth: "pen",
            borderColor: "accent.primary",
            backgroundColor: "accent.subtleBg",
          },
          touch: {
            gap: 2.5,
            paddingLeft: "screenInset",
            paddingRight: "screenInset",
          },
          touchBar: {
            gap: 2.5,
            paddingLeft: 3,
            paddingRight: "screenInset",
            borderLeftWidth: "pen",
            borderColor: "accent.primary",
            backgroundColor: "accent.subtleBg",
          },
        },
        fill: {
          held: { backgroundColor: "fillHover" },
          jump: { backgroundColor: "fillActive" },
        },
        hover: { row: { backgroundColor: "fillHover" } },
      },
    },
    /** Held on every row, so a run's words line up under its first. */
    lead: {
      base: { width: "faceLarge" },
      when: {
        density: {
          cozy: { marginTop: 0.5 },
          // As tall as a line of words, which its time is centered on.
          compact: {
            width: 14,
            height: 6,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "flex-end",
          },
          // The face sits beside the last of a stack.
          bubbles: { justifyContent: "flex-end" },
        },
        space: { quiet: { height: 0 } },
        edge: { touch: { width: "face", marginTop: 0 } },
      },
    },
    /** The lead and the words again, under a quote over the whole row. */
    line: {
      base: { flexDirection: "row" },
      when: {
        density: { cozy: { gap: 3.5 }, compact: { gap: 2 } },
        edge: { touch: { gap: 2.5 } },
      },
    },
  },
});
export type MessageFrameLook = typeof messageFrameLook;
