import type { noteLook } from "./note.look";
import type { NoteProps } from "./note.model";

type Part = keyof typeof noteLook.parts;

/**
 * Every state a note can be in, and the parts either drawing must show in it,
 * in order. Written out, not worked out from the model.
 */
export const noteStates: Record<string, { props: NoteProps; draws: Part[] }> = {
  "someone else's": {
    props: {
      face: null,
      name: "Devin",
      day: "Yesterday",
      words: "Easy to talk to. Asked good questions about the house.",
    },
    draws: ["frame", "main", "head", "name", "day", "words"],
  },
  "on a colored card": {
    props: {
      face: null,
      name: "Sam",
      day: "December 14",
      words: "Knows half the pledge class already.",
      on: "card",
    },
    draws: ["frame", "main", "head", "name", "day", "words"],
  },
  "one you can change": {
    props: {
      face: null,
      name: "You",
      day: "June 14, edited",
      words: "Bring them to the cookout.",
      menu: "More",
    },
    draws: ["frame", "main", "head", "name", "day", "words", "menu"],
  },
};
