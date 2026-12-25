import type { AnswerMarkProps } from "./answer-mark.model";

/** Every state an answer can be in. All of them draw every part. */
export const answerMarkStates: Record<string, AnswerMarkProps> = {
  "yes, not given": { answer: "yes" },
  "if needed, not given": { answer: "maybe" },
  "no, not given": { answer: "no" },
  "yes, given": { answer: "yes", held: true },
  "if needed, given": { answer: "maybe", held: true },
  "no, given": { answer: "no", held: true },
  "yes, given, on a closed card": { answer: "yes", held: true, off: true },
  "no, on a closed card": { answer: "no", off: true },
};
