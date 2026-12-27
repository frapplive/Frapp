import { FILLED, FILLED_VARIANTS, FILLED_WHEN } from "../field-control/filled";
import { look } from "../look/look";

/**
 * A text field's pill on one line, whose corner holds as its chips wrap, so
 * several lines are a box, not a stretched capsule.
 */
export const toFieldLook = look({
  name: "to-field",
  variants: {
    // Its chips are a finger's, taller than a pointer's.
    hand: ["finger"],
    ...FILLED_VARIANTS,
  },
  parts: {
    frame: {
      base: {
        ...FILLED,
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 1.5,
        minHeight: "controlLarge",
        paddingVertical: 1.5,
        paddingLeft: "controlInset",
        paddingRight: "controlInset",
        borderRadius: "fieldGrows",
      },
      when: FILLED_WHEN,
    },
    label: { base: { text: "label", color: "textMuted", paddingRight: 1 } },
    // As tall as its chips, so a line holds both.
    query: {
      base: {
        flexGrow: 1,
        flexShrink: 1,
        // Room to type beside the last chip before the line wraps.
        minWidth: "quarter",
        height: "chip",
        paddingVertical: 0,
        typed: "body",
        color: "text",
      },
      when: { hand: { finger: { height: "controlSmall" } } },
    },
  },
});
export type ToFieldLook = typeof toFieldLook;
