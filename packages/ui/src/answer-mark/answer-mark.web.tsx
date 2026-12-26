import { webLook } from "../look/web";
import type { AnswerMarkLook } from "./answer-mark.look";
import {
  ANSWER_MARK_VIEW,
  ANSWER_MARKS,
  answerMarkLine,
  type AnswerMarkProps,
} from "./answer-mark.model";

const uiClass = webLook<AnswerMarkLook>("answer-mark");

/** One answer. What a press does, and its name, are the caller's. */
export function AnswerMark({ answer, held, off }: AnswerMarkProps) {
  const picks = {
    held: held ? answer : undefined,
    state: off ? "off" : undefined,
  } as const;
  return (
    <span aria-hidden="true" className={uiClass("round", picks)}>
      <span className={uiClass("glyph")}>
        <svg viewBox={ANSWER_MARK_VIEW} fill="none">
          <path
            d={ANSWER_MARKS[answer]}
            strokeWidth={answerMarkLine(held)}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={uiClass("line", { held: picks.held })}
          />
        </svg>
      </span>
    </span>
  );
}
