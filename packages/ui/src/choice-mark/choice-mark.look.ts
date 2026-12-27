import { look } from "../look/look";

/**
 * The mark before a choice. Empty is a ring; ticked is the main button's
 * white with a dark tick, never the chapter's color, because a tick is an
 * answer given, not a thing that is on.
 */
export const choiceMarkLook = look({
  name: "choice-mark",
  variants: {
    shape: ["round", "square"],
    state: ["checked", "late"],
    now: ["held"],
  },
  parts: {
    frame: {
      base: {
        width: "icon",
        height: "icon",
        alignItems: "center",
        justifyContent: "center",
        borderWidth: "pen",
        borderColor: "controlMark",
      },
      when: {
        shape: {
          round: { borderRadius: "full" },
          square: { borderRadius: "mark" },
        },
        state: {
          checked: { borderColor: "mainButton", backgroundColor: "mainButton" },
          late: { borderColor: "bad" },
        },
        now: { held: { opacity: "disabled" } },
      },
    },
  },
});
export type ChoiceMarkLook = typeof choiceMarkLook;
