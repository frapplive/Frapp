import type { noteLook } from "./note.look";
import type { NoteProps } from "./note.model";

type Part = keyof typeof noteLook.parts;

/**
 * Every state a note can be in, and the parts either drawing must show in it,
 * in order. Written out, not worked out from the model.
 */
export const noteStates: Record<string, { props: NoteProps; draws: Part[] }> = {
  "a task due today, on its own": {
    props: { title: "Order pizza", line: "Due today at 5 PM", box: "open" },
    draws: [
      ...(["frame", "fold", "foldFace", "box", "boxLine"] as const),
      ...(["words", "title", "line"] as const),
    ],
  },
  "a late task beside another note": {
    props: {
      title: "Fall budget review",
      line: "Due yesterday",
      box: "open",
      late: true,
      size: "square",
      lean: "left",
    },
    draws: [
      ...(["frame", "fold", "foldFace", "box", "boxLine"] as const),
      ...(["words", "title", "line"] as const),
    ],
  },
  "a task just ticked": {
    props: { title: "Order pizza", line: "Due today", box: "done" },
    draws: [
      ...(["frame", "fold", "foldFace", "box", "boxLine", "tick"] as const),
      ...(["words", "title", "line"] as const),
    ],
  },
  "something somebody asks": {
    props: {
      title: "Which weekend for the retreat?",
      line: "Poll in general · closes tomorrow",
      lead: "?",
      size: "square",
      lean: "right",
    },
    draws: [
      ...(["frame", "fold", "foldFace", "lead"] as const),
      ...(["words", "title", "line", "clip", "clipWire"] as const),
    ],
  },
  "one in a sidebar, with nothing more to say": {
    props: { title: "Bid vote · 3 left", lead: "?", size: "small" },
    draws: [
      ...(["frame", "fold", "foldFace", "lead"] as const),
      ...(["words", "title"] as const),
    ],
  },
};
