import { look } from "../look/look";

/** Someone who joined, as a room of the house with its light on (M-Join). */
export const movedInLook = look({
  name: "moved-in",
  variants: {},
  parts: {
    tile: {
      base: {
        alignSelf: "flex-start",
        maxWidth: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        paddingVertical: 2,
        paddingLeft: 2,
        paddingRight: 4,
        borderRadius: "group",
        borderWidth: "hair",
        borderColor: "line",
        backgroundColor: "raised",
      },
    },
    room: {
      base: {
        width: "faceLarge",
        height: "faceLarge",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "tile",
        borderWidth: "hair",
        borderColor: "houseLitEdge",
        backgroundColor: "houseLit",
        shadow: "roomGlow",
      },
    },
    words: {
      base: {
        flexShrink: 1,
        text: "label",
        textWeight: "semibold",
        color: "text",
      },
    },
  },
});
export type MovedInLook = typeof movedInLook;
