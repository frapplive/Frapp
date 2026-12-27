import { look } from "../look/look";

/** A word printed small on dark card: "Required", "10 points", "Attended". */
export const labelLook = look({
  name: "label",
  variants: {
    ink: ["good", "bad", "plain"],
    card: ["good", "bad", "plain"],
  },
  parts: {
    row: { base: { flexDirection: "row", flexWrap: "wrap", gap: 1.5 } },
    frame: {
      base: {
        maxWidth: "full",
        paddingLeft: 1.5,
        paddingRight: 1.5,
        borderRadius: "mark",
        backgroundColor: "paper.labelNight",
      },
      when: {
        card: {
          good: { backgroundColor: "paper.labelTask" },
          bad: { backgroundColor: "paper.labelTask" },
          plain: { backgroundColor: "paper.labelTask" },
        },
      },
    },
    word: {
      base: { text: "meta", textWeight: "bold", color: "paper.inkLight" },
      when: {
        ink: {
          good: { color: "paper.inkGreenLight" },
          bad: { color: "paper.inkRustLight" },
          plain: { color: "paper.inkLight" },
        },
        card: {
          good: { color: "paper.inkGreenLight" },
          bad: { color: "paper.inkLate" },
          plain: { color: "paper.inkLight" },
        },
      },
    },
  },
});
export type LabelLook = typeof labelLook;
