import { look } from "../look/look";

/** What leads a link's card: the page's own picture, or its mark on a tile. */
export const linkPictureLook = look({
  name: "link-picture",
  variants: {},
  parts: {
    picture: {
      base: {
        width: 12,
        height: 16,
        borderRadius: "chip",
        overflow: "hidden",
        backgroundColor: "fillActive",
      },
    },
    tile: {
      base: {
        width: 10,
        height: 10,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "tile",
        backgroundColor: "fillActive",
        color: "text",
      },
    },
  },
});
export type LinkPictureLook = typeof linkPictureLook;
