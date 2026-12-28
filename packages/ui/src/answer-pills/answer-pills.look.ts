import { look } from "../look/look";

/** A question's answers, each a button of its own, one beside another. */
export const answerPillsLook = look({
  name: "answer-pills",
  variants: { size: ["row", "stage"] },
  parts: {
    pills: {
      base: { flexDirection: "row", flexWrap: "wrap", gap: 2 },
      when: { size: { row: { gap: 1.5 }, stage: { gap: 2.5 } } },
    },
    /** One, which on a page of its own takes an even share of the line. */
    one: { base: {}, when: { size: { stage: { flex: 1 } } } },
  },
});
export type AnswerPillsLook = typeof answerPillsLook;
