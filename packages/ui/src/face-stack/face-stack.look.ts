import { look } from "../look/look";

export const faceStackLook = look({
  name: "face-stack",
  variants: {
    /** Over the one before it, which the first has none of. */
    over: ["face", "ring"],
    /** The page's own ground round it: a web pane's, or a phone screen's. */
    ring: ["pane", "ground"],
  },
  parts: {
    frame: { base: { flexDirection: "row" } },
    face: {
      base: {},
      when: {
        over: { face: { overlap: 1 }, ring: { overlap: 2 } },
        ring: {
          pane: {
            borderWidth: "pen",
            borderColor: "pane",
            borderRadius: "full",
          },
          ground: {
            borderWidth: "pen",
            borderColor: "ground",
            borderRadius: "full",
          },
        },
      },
    },
  },
});
export type FaceStackLook = typeof faceStackLook;
