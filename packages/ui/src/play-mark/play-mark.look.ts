import { look } from "../look/look";

/** The round play mark over a video's first frame. */
export const playMarkLook = look({
  name: "play-mark",
  // Over a tile or a card, or over a thumbnail in the viewer's strip.
  variants: { size: ["large", "small"] },
  parts: {
    frame: {
      base: {
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "full",
        backgroundColor: "float",
        shadow: "bar",
      },
      when: {
        size: {
          large: { width: "controlLarge", height: "controlLarge" },
          small: { width: "iconLarge", height: "iconLarge" },
        },
      },
    },
  },
});
export type PlayMarkLook = typeof playMarkLook;
