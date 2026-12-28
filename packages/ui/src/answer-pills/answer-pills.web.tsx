"use client";

import { Button } from "../button/button.web";
import { webLook } from "../look/web";
import type { AnswerPillsLook } from "./answer-pills.look";
import {
  answerButton,
  type AnswerPillsProps,
  pillPicks,
} from "./answer-pills.model";

const uiClass = webLook<AnswerPillsLook>("answer-pills");

/**
 * A question's answers as separate buttons, the one given in white: a vote's
 * Yes, No and Abstain (#7674). Any of them can be pressed again to change it.
 *
 * Every one records its press under the same `track`, never its answer, so
 * nothing that leaves the app tells a secret vote's answers apart. And each
 * is a button of its own, so moving between them with a key answers nothing.
 * Both are what set it apart from `Choice`.
 */
export function AnswerPills<T extends string>({
  options,
  onPick,
  label,
  track,
  size = "row",
}: AnswerPillsProps<T>) {
  const picks = pillPicks(size);
  return (
    <div role="group" aria-label={label} className={uiClass("pills", picks)}>
      {options.map((option) => (
        <div key={option.answer} className={uiClass("one", picks)}>
          <Button
            {...answerButton(size, option)}
            track={track}
            onClick={() => {
              if (!option.picked || size === "stage") onPick(option.answer);
            }}
          />
        </div>
      ))}
    </div>
  );
}
