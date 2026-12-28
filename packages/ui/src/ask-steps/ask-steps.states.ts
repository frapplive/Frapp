import type { AskWorkStep } from "@repo/validation";
import type { AskStepsProps } from "./ask-steps.model";

const pointWords = { point: "point", points: "points" };
const read = (step: Partial<AskWorkStep>): AskWorkStep => ({
  key: "call:1",
  kind: "minutes",
  label: "Reading minutes",
  state: "done",
  found: 2,
  names: ["Chapter", "Cabinet"],
  ...step,
});

export const askStepsStates: Record<string, AskStepsProps> = {
  "before its first read": {
    turn: { phase: "working", step: "search", answer: null },
    pointWords,
  },
  reading: {
    turn: {
      phase: "working",
      step: "search",
      answer: null,
      steps: [
        read({ state: "working", kind: "tasks", label: "Reading your tasks" }),
      ],
    },
    pointWords,
  },
  "nothing read": {
    turn: {
      phase: "done",
      thoughtMs: 3_000,
      answer: { status: "answered" },
    },
    pointWords,
  },
  "two kinds read": {
    turn: {
      phase: "done",
      thoughtMs: 12_000,
      answer: { status: "answered" },
      steps: [read({}), read({ key: "call:2", kind: "tasks", names: [] })],
    },
    pointWords,
  },
};
