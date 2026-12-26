import { look } from "../look/look";

/** The one thing to do with a card, at its end: gold, or quiet. */
export const takeLook = look({
  name: "take",
  variants: { tone: ["quiet"], button: ["held"] },
  parts: {
    frame: {
      base: {
        width: "taskTake",
        height: "control",
        alignItems: "center",
        justifyContent: "center",
        paddingLeft: 2,
        paddingRight: 2,
        borderRadius: "full",
        backgroundColor: "event.amber",
      },
      when: {
        tone: { quiet: { backgroundColor: "paper.labelNight" } },
        button: { held: { opacity: "disabled" } },
      },
    },
    word: {
      base: { text: "label", textWeight: "bold", color: "paper.ink" },
      when: { tone: { quiet: { color: "paper.inkLight" } } },
    },
  },
});
export type TakeLook = typeof takeLook;
