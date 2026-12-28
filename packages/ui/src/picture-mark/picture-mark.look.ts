import { look } from "../look/look";

/**
 * A word on the corner of a picture: what kind it is, or how long it runs.
 */
export const pictureMarkLook = look({
  name: "picture-mark",
  variants: { says: ["kind", "length"] },
  parts: {
    frame: {
      base: {
        position: "absolute",
        bottom: 1.5,
        paddingLeft: 1.5,
        paddingRight: 1.5,
        backgroundColor: "float",
      },
      when: {
        says: {
          kind: {
            left: 1.5,
            paddingVertical: 0.5,
            borderRadius: "control",
            borderWidth: "hair",
            borderColor: "lineStrong",
          },
          length: { right: 1.5, borderRadius: "chip" },
        },
      },
    },
    words: {
      base: { color: "text" },
      when: {
        says: { kind: { text: "caption" }, length: { text: "small" } },
      },
    },
  },
});
export type PictureMarkLook = typeof pictureMarkLook;
