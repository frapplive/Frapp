import { look } from "../look/look";

/** An upvote before a row's words: an arrow over how many there are. */
export const upvoteLook = look({
  name: "upvote",
  variants: {
    by: ["touch"],
    yours: ["on"],
    hover: ["fill"],
    press: ["fill"],
  },
  parts: {
    frame: {
      base: {
        width: 12,
        height: 12,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "tile",
        backgroundColor: "fillControl",
        color: "text",
      },
      when: {
        by: { touch: { width: "touch" } },
        yours: {
          on: { backgroundColor: "accent.subtleBg", color: "accent.text" },
        },
        hover: { fill: { backgroundColor: "fillControlHover" } },
        press: { fill: { backgroundColor: "fillControlPressed" } },
      },
    },
    count: {
      base: { text: "meta", textWeight: "bold", color: "text" },
      when: { yours: { on: { color: "accent.text" } } },
    },
  },
});
export type UpvoteLook = typeof upvoteLook;
