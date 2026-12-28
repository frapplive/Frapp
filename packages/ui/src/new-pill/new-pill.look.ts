import { look } from "../look/look";

/**
 * Where what the reader hasn't read starts, while that is out of view, and the
 * way to be done with it: two presses in one floating pill.
 */
export const newPillLook = look({
  name: "new-pill",
  variants: { is: ["quiet"], hover: ["fill"], press: ["fill"] },
  parts: {
    frame: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        borderRadius: "button",
        borderWidth: "hair",
        borderColor: "line",
        backgroundColor: "float",
        shadow: "bar",
      },
    },
    press: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 1.5,
        height: "controlSmall",
        paddingLeft: 3,
        paddingRight: 3,
        borderRadius: "button",
      },
      when: {
        hover: { fill: { backgroundColor: "fillActive" } },
        press: { fill: { backgroundColor: "fillActive" } },
      },
    },
    words: {
      base: { text: "small", textWeight: "semibold", color: "text" },
      when: { is: { quiet: { color: "textMuted" } } },
    },
    /** Between the two. */
    rule: { base: { height: 4, borderLeftWidth: "hair", borderColor: "line" } },
  },
});
export type NewPillLook = typeof newPillLook;
