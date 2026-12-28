import type { AnswerPillsProps } from "./answer-pills.model";

type Said = Pick<AnswerPillsProps<string>, "options" | "size">;

const options = (picked?: string) =>
  ["Yes", "No", "Abstain"].map((label) => ({
    answer: label.toLowerCase(),
    label,
    picked: label === picked,
  }));

/** Every way a question's answers stand. */
export const answerPillsStates: Record<string, Said> = {
  "not answered yet": { options: options() },
  "in a list": { options: options("No"), size: "row" },
  "a page's question, answered": { options: options("Yes"), size: "stage" },
  "what Frapp asks": { options: options(), size: "reply" },
};
