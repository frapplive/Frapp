import type { taskCardLook } from "./task-card.look";
import type {
  OpenedTaskProps,
  TaskCardProps,
  TaskStepProps,
  WrittenTaskProps,
} from "./task-card.model";

type Part = keyof typeof taskCardLook.parts;

/**
 * Every state a task's card, an opened one and a step of one can be in, and
 * the parts either drawing must show in it, in order. Written out, not worked
 * out from the model.
 */
export const taskCardStates: Record<
  string,
  { props: TaskCardProps; draws: Part[] }
> = {
  "a task due today": {
    props: { title: "Order pizza", line: "Due today at 5 PM", box: "open" },
    draws: ["frame", "stub", "body", "words", "title", "line"],
  },
  "a late one": {
    props: {
      title: "Fall budget review",
      line: "Due yesterday",
      box: "open",
      late: true,
    },
    draws: ["frame", "stub", "body", "words", "title", "line"],
  },
  "one just ticked": {
    props: { title: "Order pizza", line: "Due today", box: "done" },
    draws: ["frame", "stub", "body", "words", "title", "line"],
  },
  "one several people have": {
    props: {
      title: "Set up the great room",
      line: "Due tomorrow",
      lead: "2",
      end: "SA",
    },
    draws: ["frame", "stub", "body", "words", "title", "line", "end"],
  },
  "one anyone may take": {
    props: {
      title: "Drive the van",
      line: "10 points",
      box: "free",
      take: "Claim",
    },
    draws: [
      ...(["frame", "stub", "body", "words"] as const),
      ...(["title", "line"] as const),
    ],
  },
  "one that can't be taken right now": {
    props: {
      title: "Set up tables for the 5K",
      line: "Due January 2",
      box: "free",
      take: "Claim",
      held: true,
    },
    draws: [
      ...(["frame", "stub", "body", "words"] as const),
      ...(["title", "line"] as const),
    ],
  },
  "something else that waits, with a menu": {
    props: { title: "Bid vote", line: "3 left", lead: "?", corner: "menu" },
    draws: ["frame", "stub", "body", "words", "title", "line"],
  },
  "one Frapp offers to make": {
    props: {
      title: "Order the banner for the 5K",
      line: "Due Tuesday, December 29 at 5:00 PM",
      lead: "SA",
      details: [{ icon: "*", words: "5 points" }],
    },
    draws: ["frame", "stub", "body", "words", "title", "line"],
  },
  "one in a sidebar, with nothing more to say": {
    props: { title: "Bid vote, 3 left", lead: "?", small: true },
    draws: ["frame", "stub", "body", "words", "title"],
  },
};

export const openedTaskStates: Record<
  string,
  { props: OpenedTaskProps<unknown>; draws: Part[] }
> = {
  "one of yours that is late": {
    props: {
      box: "open",
      name: "Circulate the chapter meeting agenda",
      due: "Due December 25",
      late: true,
      by: "Given by you",
      about: "Send the draft to exec, then pin it.",
      labels: [{ word: "5 points", ink: "plain" }],
      menu: "…",
      children: "Send the draft",
    },
    draws: [
      ...(["sheet", "side", "main", "head", "nameBox", "name"] as const),
      ...(["due", "by", "about", "steps", "menu"] as const),
    ],
  },
  "one you finished, with more time asked for": {
    props: {
      box: "done",
      name: "Reconcile October dues ledger",
      due: "Due December 23",
      asked: [{ text: "More time wasn't approved", bad: true }],
    },
    draws: [
      ...(["sheet", "side", "main", "head"] as const),
      ...(["nameBox", "name", "due", "asked"] as const),
    ],
  },
  "one somebody else has": {
    props: {
      lead: "SA",
      name: "Book the banquet hall deposit",
      due: "Due December 27",
    },
    draws: ["sheet", "side", "main", "head", "nameBox", "name", "due"],
  },
  "a new one": {
    props: {
      box: "free",
      name: "Task name",
      writing: true,
      about: "Add details",
      children: "Add a step",
    },
    draws: [
      ...(["sheet", "side", "main", "head"] as const),
      ...(["nameBox", "name", "about", "steps"] as const),
    ],
  },
};

export const writtenTaskStates: Record<
  string,
  { props: WrittenTaskProps<unknown>; draws: Part[] }
> = {
  "one with somebody": {
    props: {
      lead: "DO",
      title: "Call the plumber",
      menu: "…",
      children: "Devin Okafor",
    },
    draws: [
      ...(["frame", "stub", "written", "room", "title"] as const),
      ...(["pills", "writtenMenu"] as const),
    ],
  },
  "one nobody has been given": {
    props: {
      lead: "□",
      title: "Send the budget",
      line: "Tess Vaughn · Suggested",
      children: "Assign",
    },
    draws: [
      ...(["frame", "stub", "written", "room", "title"] as const),
      ...(["line", "pills"] as const),
    ],
  },
  "one just added": {
    props: { title: "What needs doing" },
    draws: ["frame", "stub", "written", "room", "title"],
  },
};

export const taskStepStates: Record<
  string,
  { props: TaskStepProps<unknown>; draws: Part[] }
> = {
  "one to do, that can be taken off": {
    props: { step: "open", words: "Send the draft", remove: (it) => it },
    draws: ["step", "mark", "stepBox", "stepWords"],
  },
  "one that is done": {
    props: { step: "done", words: "Ask exec for items" },
    draws: ["step", "mark", "stepBox", "stepWords"],
  },
  "one on a task nobody has taken": {
    props: { step: "bullet", words: "Load the van" },
    draws: ["step", "mark", "bullet", "stepBox", "stepWords"],
  },
  "one still to write": {
    props: { step: "add", words: "Add a step" },
    draws: ["step", "mark", "stepBox", "stepWords"],
  },
};
