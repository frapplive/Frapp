import { look } from "../look/look";

/** What was done with a thing, checked off, and the way to where it went. */
export const doneLinkLook = look({
  name: "done-link",
  variants: { by: ["touch"], hover: ["fill"], press: ["fill"] },
  parts: {
    frame: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 1.5,
        height: "controlSmall",
        paddingLeft: 2,
        paddingRight: 2,
        borderRadius: "button",
      },
      when: {
        by: { touch: { height: "control" } },
        hover: { fill: { backgroundColor: "fillHover" } },
        press: { fill: { backgroundColor: "fillActive" } },
      },
    },
    check: { base: { color: "ok" } },
    words: {
      base: { text: "label", textWeight: "semibold", color: "text" },
      when: { by: { touch: { textWeight: "bold" } } },
    },
  },
});
export type DoneLinkLook = typeof doneLinkLook;
