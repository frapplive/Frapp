import { look } from "../look/look";

/** One photo cropped to a square, as a phone's own photo grids draw them. */
export const photoSquareLook = look({
  name: "photo-square",
  variants: { size: ["small"] },
  parts: {
    frame: {
      base: {
        width: "full",
        aspectRatio: 1,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        borderRadius: "group",
        backgroundColor: "fillActive",
        color: "textFaint",
      },
      when: { size: { small: { borderRadius: "bar" } } },
    },
  },
});
export type PhotoSquareLook = typeof photoSquareLook;
