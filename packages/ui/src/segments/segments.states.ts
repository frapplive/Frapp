import type { segmentsLook } from "./segments.look";
import type { SegmentOption } from "./segments.model";

type Part = keyof typeof segmentsLook.parts;
type Answer = "here" | "late" | "excused";

const ANSWER: Part[] = ["segment", "pad", "words", "pad"];
const COUNTED: Part[] = ["segment", "pad", "words", "count", "pad"];

const ANSWERS: readonly SegmentOption<Answer>[] = [
  { value: "here", label: "Here", tone: "ok" },
  { value: "late", label: "Late", tone: "warn" },
  { value: "excused", label: "Excused" },
];

/** Every way a few short choices are drawn, and what is heard of each. */
export const segmentsStates: Record<
  string,
  {
    options: readonly SegmentOption<Answer>[];
    value: Answer | null;
    draws: Part[];
    says: string[];
  }
> = {
  "nothing answered yet": {
    options: ANSWERS,
    value: null,
    draws: ["track", ...ANSWER, ...ANSWER, ...ANSWER],
    says: ["Here", "Late", "Excused"],
  },
  "an answer that is a yes": {
    options: ANSWERS,
    value: "here",
    draws: ["track", ...ANSWER, ...ANSWER, ...ANSWER],
    says: ["Here", "Late", "Excused"],
  },
  "an answer that is a caution": {
    options: ANSWERS,
    value: "late",
    draws: ["track", ...ANSWER, ...ANSWER, ...ANSWER],
    says: ["Here", "Late", "Excused"],
  },
  "a plain answer": {
    options: ANSWERS,
    value: "excused",
    draws: ["track", ...ANSWER, ...ANSWER, ...ANSWER],
    says: ["Here", "Late", "Excused"],
  },
  "how many are in each, and one that waits on someone": {
    options: [
      { value: "here", label: "Here", count: 47 },
      { value: "late", label: "Late", count: 5, countTone: "warn" },
    ],
    value: "here",
    draws: ["track", ...COUNTED, ...COUNTED],
    says: ["Here, 47", "Late, 5"],
  },
  "one that can't be picked": {
    options: [
      { value: "here", label: "Here" },
      { value: "late", label: "Late", disabled: true },
    ],
    value: "here",
    draws: ["track", ...ANSWER, ...ANSWER],
    says: ["Here", "Late"],
  },
  "answered, and can't change": {
    options: ANSWERS.map((option) => ({ ...option, disabled: true })),
    value: "excused",
    draws: ["track", ...ANSWER, ...ANSWER, ...ANSWER],
    says: ["Here", "Late", "Excused"],
  },
};
