import { look } from "../look/look";

/** What is offered as someone types, over the field they type in. */
export const suggestListLook = look({
  name: "suggest-list",
  variants: { by: ["touch"] },
  parts: {
    // Under a finger it is a run of rows in what holds the field. It scrolls
    // past five or six of them, clear of the keyboard on a small phone.
    list: {
      base: {},
      when: {
        by: {
          touch: {
            maxHeight: "pickerList",
            paddingVertical: 1.5,
            paddingLeft: 1.5,
            paddingRight: 1.5,
          },
        },
      },
    },
    // A symbol in a face's square, so names line up under people's.
    glyph: {
      base: {
        width: "faceSmall",
        height: "faceSmall",
        alignItems: "center",
        justifyContent: "center",
        color: "textMuted",
      },
    },
  },
});
export type SuggestListLook = typeof suggestListLook;
