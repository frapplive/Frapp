import { look } from "../look/look";

/** A word printed small on paper: "Required", "10 points", "Attended". */
export const labelLook = look({
  name: "label",
  variants: {
    ink: ["good", "bad", "plain"],
    night: ["good", "bad", "plain"],
  },
  parts: {
    row: { base: { flexDirection: "row", flexWrap: "wrap", gap: 1.5 } },
    frame: {
      base: {
        maxWidth: "full",
        paddingLeft: 1.5,
        paddingRight: 1.5,
        borderRadius: "mark",
        backgroundColor: "paper.label",
      },
      when: {
        night: {
          good: { backgroundColor: "paper.labelNight" },
          bad: { backgroundColor: "paper.labelNight" },
          plain: { backgroundColor: "paper.labelNight" },
        },
      },
    },
    word: {
      base: { text: "meta", textWeight: "bold", color: "paper.inkMuted" },
      when: {
        ink: {
          good: { color: "paper.inkGreen" },
          bad: { color: "paper.inkRust" },
          plain: { color: "paper.inkMuted" },
        },
        night: {
          good: { color: "paper.inkGreenLight" },
          bad: { color: "paper.inkRustLight" },
          plain: { color: "paper.inkLight" },
        },
      },
    },
  },
});
export type LabelLook = typeof labelLook;
