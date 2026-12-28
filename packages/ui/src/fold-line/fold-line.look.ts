import { look } from "../look/look";

/** A quiet line that shows more of what is over it, or folds it away again. */
export const foldLineLook = look({
  name: "fold-line",
  variants: { size: ["small"], hover: ["fill"], press: ["fill"] },
  parts: {
    frame: {
      base: {
        width: "full",
        minHeight: "control",
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        paddingLeft: "controlInset",
        paddingRight: "controlInset",
        borderRadius: "control",
        color: "textMuted",
      },
      when: {
        size: {
          small: {
            minHeight: "navRowDense",
            gap: 2.5,
            paddingLeft: 2.5,
            paddingRight: 2.5,
          },
        },
        hover: { fill: { backgroundColor: "fillHover", color: "text" } },
        press: { fill: { backgroundColor: "fillHover" } },
      },
    },
    words: {
      base: { flex: 1, text: "label" },
      when: { size: { small: { text: "small" } } },
    },
  },
});
export type FoldLineLook = typeof foldLineLook;
