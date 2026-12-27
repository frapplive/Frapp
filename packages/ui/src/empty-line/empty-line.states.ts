import type { emptyLineLook } from "./empty-line.look";
import type { EmptyLineProps } from "./empty-line.model";

type Part = keyof typeof emptyLineLook.parts;

export const emptyLineStates: Record<
  string,
  { props: EmptyLineProps; draws: Part[]; says: string[] }
> = {
  "nothing there": {
    props: { line: "No tasks yet." },
    draws: ["frame", "line"],
    says: ["No tasks yet."],
  },
  "not known yet": {
    props: { line: null, action: "Give a task" },
    draws: ["frame", "line"],
    says: [],
  },
};
