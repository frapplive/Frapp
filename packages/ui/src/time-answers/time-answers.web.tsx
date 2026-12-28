"use client";

import { useId, useState } from "react";
import {
  FIND_TIME_CARD_WORDS,
  type FindTimeRow,
} from "@repo/chat-core/find-time-card";
import { AnswerMark } from "../answer-mark/answer-mark.web";
import { EmojiText } from "../emoji/emoji.web";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { LinkButton } from "../link-button/link-button.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { ProgressBar } from "../progress/progress.web";
import { Symbol } from "../symbol/symbol.web";
import type { TimeAnswersLook } from "./time-answers.look";
import {
  ANSWER_COLUMNS,
  TIME_TRACKS,
  timeBar,
  timePicks,
  type TimeAnswersProps,
} from "./time-answers.model";

const uiClass = webLook<TimeAnswersLook>("time-answers");
/** What stands beside the answers goes over them in a narrow card. */
const FOLD_CLASS =
  "fr:@max-answers-fold:flex-col fr:@max-answers-fold:items-stretch";
const PRESS_CLASS = `fr:cursor-pointer fr:disabled:cursor-default ${FOCUS_CLASS}`;

/**
 * Times to meet, each with how many said what, a bar of it, and Yes, If needed
 * and No beside it. A press on a time shows who said what.
 */
export function TimeAnswers({ facts, rows, foot, ...asks }: TimeAnswersProps) {
  return (
    <div className="fr:@container">
      <div className={uiClass("head", {}, FOLD_CLASS)}>
        <p className={uiClass("facts")}>{facts}</p>
        {/* Each button says its own answer to a screen reader. */}
        <div aria-hidden="true" className={uiClass("answers")}>
          {ANSWER_COLUMNS.map(({ answer, label }) => (
            <span key={answer} className={uiClass("heading")}>
              <span
                className={uiClass("headingWords", {}, "fr:whitespace-nowrap")}
              >
                {label}
              </span>
            </span>
          ))}
        </div>
      </div>
      <ul className={uiClass("all", {}, "fr:list-none")}>
        {rows.map((row, at) => (
          <Time key={row.id} row={row} at={at} {...asks} />
        ))}
      </ul>
      <div className={uiClass("foot")}>
        <p className={uiClass("footWords")}>{foot}</p>
      </div>
    </div>
  );
}

function Time({
  row,
  at,
  canAnswer,
  onAnswer,
  saidOf,
  onMake,
}: Pick<TimeAnswersProps, "canAnswer" | "onAnswer" | "saidOf" | "onMake"> & {
  row: FindTimeRow;
  at: number;
}) {
  const [open, setOpen] = useState(false);
  const saidId = useId();
  const symbol = open ? "collapse" : "expand";
  const lastWord = row.counts.lastIndexOf(" ") + 1;
  return (
    <li className={uiClass("row", timePicks(at))}>
      <div className={uiClass("line", {}, FOLD_CLASS)}>
        <button
          type="button"
          {...pressAttributes(TIME_TRACKS.time)}
          aria-expanded={open}
          aria-controls={open ? saidId : undefined}
          onClick={() => setOpen(!open)}
          className={uiClass(
            "time",
            { hover: "fill", press: "fill" },
            `fr:-ml-2 fr:text-left ${PRESS_CLASS}`,
          )}
        >
          <span className={uiClass("day")}>{row.day}</span>
          {/* The chevron is on this line, so "Wednesday, December 30" fits. */}
          <span className={uiClass("counts")}>
            <span className={uiClass("clock")}>{row.time}</span> ·{" "}
            {row.counts.slice(0, lastWord)}
            {/* Kept with the last word, never on a line of its own. */}
            <span className="fr:whitespace-nowrap">
              {row.counts.slice(lastWord)}
              <Symbol
                name={symbol}
                size="small"
                className="fr:ml-1 fr:inline fr:align-text-bottom fr:text-text-faint"
              />
            </span>
          </span>
          <span className={uiClass("bar")}>
            <ProgressBar {...timeBar(row)} />
          </span>
        </button>
        <div role="group" aria-label={row.label} className={uiClass("answers")}>
          {ANSWER_COLUMNS.map(({ answer }) => (
            <button
              key={answer}
              type="button"
              {...pressAttributes(TIME_TRACKS.answer)}
              aria-pressed={row.mine === answer}
              aria-label={FIND_TIME_CARD_WORDS.answerFor(answer, row.label)}
              disabled={!canAnswer}
              onClick={() => onAnswer(row.id, answer)}
              className={uiClass(
                "answer",
                { hover: "fill", press: "fill" },
                `${PRESS_CLASS} ${REACH_CLASS}`,
              )}
            >
              <AnswerMark
                answer={answer}
                held={row.mine === answer}
                off={!canAnswer}
              />
            </button>
          ))}
        </div>
      </div>
      {open ? (
        <div id={saidId} className={uiClass("said")}>
          {saidOf(row.id).map(({ label, names }) => (
            <p key={label} className={uiClass("names", {}, "fr:break-words")}>
              <span className={uiClass("lead")}>{label}:</span>{" "}
              <EmojiText text={names} />
            </p>
          ))}
          {row.makeLabel ? (
            <div className={uiClass("make")}>
              <LinkButton
                label={row.makeLabel}
                size="meta"
                track={TIME_TRACKS.make}
                onClick={() => onMake(row.id)}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
