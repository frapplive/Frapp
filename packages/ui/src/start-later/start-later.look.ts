import { look } from "../look/look";

/** The quiet way on: words under the main button of a step. */
export const startLaterLook = look({
  name: "start-later",
  variants: {
    /** Beside the house, where the words start at one side. */
    at: ["beside"],
    is: ["strong", "held"],
    hover: ["words"],
    press: ["words"],
  },
  parts: {
    frame: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        alignSelf: "center",
        gap: 2,
        flexShrink: 1,
        minHeight: "touch",
        maxWidth: "full",
        paddingLeft: 4,
        paddingRight: 4,
        color: "textMuted",
      },
      when: {
        at: {
          beside: { alignSelf: "flex-start", paddingLeft: 0, paddingRight: 0 },
        },
        is: { strong: { color: "text" }, held: { color: "textFaint" } },
        hover: { words: { color: "text" } },
        press: { words: { color: "text" } },
      },
    },
    // In the color of the whole.
    words: { base: { flexShrink: 1, text: "label", textWeight: "medium" } },
  },
});
export type StartLaterLook = typeof startLaterLook;
