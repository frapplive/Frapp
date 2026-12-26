import { look } from "../look/look";

/** The one thing most people do with a card, as a gold button at its end. */
export const takeLook = look({
  name: "take",
  variants: { button: ["held"] },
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
      when: { button: { held: { opacity: "disabled" } } },
    },
    word: { base: { text: "label", textWeight: "bold", color: "paper.ink" } },
  },
});
export type TakeLook = typeof takeLook;
