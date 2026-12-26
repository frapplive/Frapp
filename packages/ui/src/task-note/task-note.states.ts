import type { taskNoteLook } from "./task-note.look";
import type { NoteStepProps, TaskNoteProps } from "./task-note.model";

type Part = keyof typeof taskNoteLook.parts;

/**
 * Every state an opened note and a step of one can be in, and the parts either
 * drawing must show in it, in order. Written out, not worked out from the
 * model.
 */
export const taskNoteStates: Record<
  string,
  { props: TaskNoteProps<unknown>; draws: Part[] }
> = {
  "one of yours that is late": {
    props: {
      box: "open",
      name: "Circulate the chapter meeting agenda",
      due: "Due December 25",
      late: true,
      urgent: true,
      by: "Given by you",
      about: "Send the draft to exec, then pin it.",
      labels: [{ word: "5 points", ink: "plain" }],
      menu: "…",
      children: "Send the draft",
    },
    draws: [
      ...(["frame", "head", "words", "nameBox", "name", "due", "by"] as const),
      ...(["about", "steps", "menu"] as const),
    ],
  },
  "one you finished, with more time asked for": {
    props: {
      box: "done",
      name: "Reconcile October dues ledger",
      due: "Due December 23",
      lines: [{ text: "More time wasn't approved", bad: true }],
    },
    draws: ["frame", "head", "words", "nameBox", "name", "due", "line"],
  },
  "one somebody else has": {
    props: { name: "Book the banquet hall deposit", due: "Due December 27" },
    draws: ["frame", "head", "words", "nameBox", "name", "due"],
  },
  "a new one": {
    props: {
      name: "Task name",
      writing: true,
      about: "Add details",
      children: "Add a step",
    },
    draws: ["frame", "head", "words", "nameBox", "name", "about", "steps"],
  },
};

export const noteStepStates: Record<
  string,
  { props: NoteStepProps<unknown>; draws: Part[] }
> = {
  "one to do, that can be taken off": {
    props: { step: "open", words: "Send the draft", remove: (it) => it },
    draws: ["step", "lead", "stepBox", "stepWords", "glyph", "pen"],
  },
  "one that is done": {
    props: { step: "done", words: "Ask exec for items" },
    draws: ["step", "lead", "stepBox", "stepWords"],
  },
  "one on a note nobody has taken": {
    props: { step: "bullet", words: "Load the van" },
    draws: ["step", "lead", "bullet", "stepBox", "stepWords"],
  },
  "one still to write": {
    props: { step: "add", words: "Add a step" },
    draws: ["step", "lead", "glyph", "pen", "stepBox", "stepWords"],
  },
};
