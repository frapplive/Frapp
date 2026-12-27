import type { progressLook } from "./progress.look";
import type {
  ProgressBarProps,
  ProgressRingProps,
  ProgressStepsProps,
} from "./progress.model";

type Part = keyof typeof progressLook.parts;
type States<P> = Record<string, { props: P; draws: Part[] }>;

/** Every state a bar can be in, and the parts either drawing shows of it. */
export const progressBarStates: States<ProgressBarProps> = {
  "nothing done": { props: { share: 0 }, draws: ["bar"] },
  "some done": { props: { share: 0.25 }, draws: ["bar", "fill"] },
  "more than all of it": { props: { share: 3 }, draws: ["bar", "fill"] },
  "others' picks": {
    props: { share: 0.4, tone: "others" },
    draws: ["bar", "fill"],
  },
  "a time's yes, then its if needed": {
    props: { share: 0.5, tone: "good", then: { share: 0.2, tone: "late" } },
    draws: ["bar", "fill", "fill"],
  },
  "a time nobody can surely make": {
    props: { share: 0, tone: "good", then: { share: 0.2, tone: "late" } },
    draws: ["bar", "fill"],
  },
};

export const progressStepsStates: States<ProgressStepsProps> = {
  "one of three": {
    props: { done: 1, total: 3 },
    draws: ["steps", "step", "step", "step"],
  },
  "all of two": {
    props: { done: 2, total: 2 },
    draws: ["steps", "step", "step"],
  },
};

export const progressRingStates: States<ProgressRingProps> = {
  "a ring with nothing done": {
    props: { share: 0, size: 20, line: 3, tone: "chapter" },
    draws: ["track"],
  },
  "a ring half done": {
    props: { share: 0.5, size: 20, line: 3, tone: "chapter" },
    draws: ["track", "drawn"],
  },
  "a photo going up": {
    props: { share: 0.04, size: 28, line: 2.5, on: "photo" },
    draws: ["track", "drawn"],
  },
};
