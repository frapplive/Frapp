import type { dialogLook } from "./dialog.look";

type Part = keyof typeof dialogLook.parts;

/** What both dialogs are given, and the parts each must then draw. */
export const dialogStates: Record<
  string,
  { props: { title: string; line?: string; children?: string }; draws: Part[] }
> = {
  "a question": {
    props: { title: "Discard your changes?" },
    draws: ["title"],
  },
  "with what it means": {
    props: {
      title: "Delete this channel?",
      line: "Its messages are deleted for everyone.",
    },
    draws: ["title", "line"],
  },
  "a title too long for one line": {
    props: {
      title: "Remove Sam Example from Test Chapter at Test University?",
    },
    draws: ["title"],
  },
  "with something to fill in": {
    props: { title: "Rename", children: "Name" },
    draws: ["title", "field"],
  },
};
