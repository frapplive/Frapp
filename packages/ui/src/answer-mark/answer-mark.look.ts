import { look } from "../look/look";

/** One answer to a time, as a small round button's face (#9181). */
export const answerMarkLook = look({
  name: "answer-mark",
  variants: { held: ["yes", "maybe", "no"], state: ["off"] },
  parts: {
    round: {
      base: {
        width: "controlSmall",
        height: "controlSmall",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "full",
        backgroundColor: "fillControl",
      },
      when: {
        held: {
          yes: { backgroundColor: "okHeld" },
          maybe: { backgroundColor: "warnHeld" },
          no: { backgroundColor: "plainHeld" },
        },
        state: { off: { opacity: "disabled" } },
      },
    },
    glyph: { base: { width: "iconSmall", height: "iconSmall" } },
    line: {
      base: { stroke: "textMuted" },
      when: {
        held: {
          yes: { stroke: "ok" },
          maybe: { stroke: "warn" },
          no: { stroke: "text" },
        },
      },
    },
  },
});
export type AnswerMarkLook = typeof answerMarkLook;
