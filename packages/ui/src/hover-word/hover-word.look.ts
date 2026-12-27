import { look } from "../look/look";

/**
 * A small ink label: light on dark turned round, with no edge and no shadow,
 * so it never reads as something to press.
 */
export const hoverWordLook = look({
  name: "hover-word",
  variants: {},
  parts: {
    bubble: {
      base: {
        maxWidth: "hoverWord",
        paddingVertical: 0.5,
        paddingLeft: 2,
        paddingRight: 2,
        borderRadius: "hoverWord",
        backgroundColor: "text",
      },
    },
    word: { base: { text: "small", textWeight: "medium", color: "ground" } },
    // Who and when.
    detail: { base: { text: "small", color: "ground" } },
  },
});
export type HoverWordLook = typeof hoverWordLook;
