import { look } from "../look/look";

/** A symbol's sizes. Its ink is what holds it, or what its caller says. */
export const symbolLook = look({
  name: "symbol",
  variants: {
    size: ["badge", "small", "regular", "large", "back", "answer"],
  },
  parts: {
    frame: {
      base: {},
      when: {
        size: {
          // In a face's corner.
          badge: { width: "iconBadge", height: "iconBadge" },
          small: { width: "iconSmall", height: "iconSmall" },
          regular: { width: "icon", height: "icon" },
          large: { width: "iconLarge", height: "iconLarge" },
          back: { width: "iconBack", height: "iconBack" },
          // Alone over a screen's one answer: You're here.
          answer: { width: "faceLarge", height: "faceLarge" },
        },
      },
    },
  },
});
export type SymbolLook = typeof symbolLook;
