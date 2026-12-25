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
    draws: ["frame", "words", "title", "line"],
  },
  "a late task beside another note": {
    props: {
      title: "Fall budget review",
      line: "Due yesterday",
      box: "open",
      late: true,
      size: "square",
    },
    draws: ["frame", "words", "title", "line"],
  },
  "a task just ticked": {
    props: { title: "Order pizza", line: "Due today", box: "done" },
    draws: ["frame", "words", "title", "line"],
  },
  "something somebody asks": {
    props: {
      title: "Which weekend for the retreat?",
      line: "Poll in general · closes tomorrow",
      lead: "?",
      size: "square",
    },
    draws: ["frame", "lead", "words", "title", "line"],
  },
  "one in a sidebar, with nothing more to say": {
    props: { title: "Bid vote · 3 left", lead: "?", size: "small" },
    draws: ["frame", "lead", "words", "title"],
  },
  "something anyone may take": {
    props: { title: "Drive the van", line: "10 points", take: "Claim" },
    draws: ["frame", "words", "title", "line", "take", "takeWord"],
  },
  "one beside another, that can't be taken right now": {
    props: {
      title: "Set up tables for the 5K",
      line: "Due January 2",
      take: "Claim",
      held: true,
      size: "square",
    },
    draws: ["frame", "words", "title", "line", "take", "takeWord"],
  },
};
