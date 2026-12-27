import { symbolOf } from "../symbol/symbol.model";

export type AnswerMarkAnswer = "yes" | "maybe" | "no";
export type AnswerMarkProps = {
  answer: AnswerMarkAnswer;
  /** The answer that was given. */
  held?: boolean;
  /** Nothing can be answered now. */
  off?: boolean;
};

/** A tick, a wave of the hand between yes and no, and a cross. */
export const ANSWER_MARKS: Record<AnswerMarkAnswer, string> = {
  yes: symbolOf({ name: "check" }).d,
  maybe: "M4 14c1.6-3.4 4.5-4 7.5-2.2S17.8 14 20 10.3",
  no: symbolOf({ name: "close" }).d,
};
export const ANSWER_MARK_VIEW = "0 0 24 24";
/** The one that was given is drawn heavier, so it isn't told by colour alone. */
export const answerMarkLine = (held: boolean | undefined) => (held ? 2.6 : 2);
