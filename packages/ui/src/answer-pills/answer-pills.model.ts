import type { ButtonProps, ButtonSize } from "../button/button.model";

export type AnswerPillsProps<T extends string> = {
  options: readonly { answer: T; label: string; picked: boolean }[];
  onPick: (answer: T) => void;
  /** What is being answered, for a screen reader. */
  label: string;
  /** The one name every pill's press is recorded under. */
  track: string;
  /**
   * `row` in a list; `stage` where a page is about the question: the answers
   * fill its line between them, and the one already picked is pressed again to
   * go on with it; `reply` to a question Frapp asks in a conversation.
   */
  size?: "row" | "stage" | "reply";
};

type PillSize = NonNullable<AnswerPillsProps<string>["size"]>;

/** What its parts are picked to be. */
export const pillPicks = (size: PillSize) =>
  ({ size: size === "reply" ? undefined : size }) as const;

/** The button an answer is: white once it is the one given. */
export const answerButton = (
  size: PillSize,
  { label, picked }: { label: string; picked: boolean },
) =>
  ({
    label,
    picked,
    variant: picked ? "main" : "quiet",
    symbol: size === "stage" && picked ? "check" : undefined,
    size: size === "stage" ? "answer" : size === "row" ? "small" : undefined,
    wide: size === "stage",
  }) satisfies ButtonProps & { size?: ButtonSize };
