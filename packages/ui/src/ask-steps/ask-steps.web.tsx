"use client";

import { ASK_STEP_SYMBOLS } from "@repo/hooks/ask-symbols";
import { useState } from "react";
import { Crest } from "../crest/crest.web";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import { ReadStep } from "../turn/turn.web";
import type { AskStepsLook } from "./ask-steps.look";
import {
  ASK_STEPS_TRACK,
  askStepsDrawn,
  askStepsLabel,
  type AskStepsProps,
} from "./ask-steps.model";

const uiClass = webLook<AskStepsLook>("ask-steps");
const PRESS_CLASS = `fr:w-fit fr:cursor-pointer fr:rounded-mark ${FOCUS_CLASS} ${REACH_CLASS}`;
/** Over the crest's light, which spreads past the crest. */
const OVER_LIGHT_CLASS = "fr:relative fr:truncate";

/** What Frapp is doing, then how long it thought, which opens what it read. */
export function AskSteps(props: AskStepsProps) {
  const [open, setOpen] = useState(false);
  const line = askStepsDrawn(props);
  if (!line) return null;
  if (line.thinking) {
    const now = "thinking";
    return (
      <p className={uiClass("line", { now }, "fr:m-0 fr:w-fit")}>
        <Crest light="breathing" />
        <span className={uiClass("words", { now }, OVER_LIGHT_CLASS)}>
          {line.words}
        </span>
      </p>
    );
  }
  const words = (
    <span className={uiClass("words", {}, "fr:truncate")}>{line.words}</span>
  );
  if (line.rows.length === 0) {
    return <p className={uiClass("line", {}, "fr:m-0 fr:w-fit")}>{words}</p>;
  }
  return (
    <div>
      <button
        {...pressAttributes(ASK_STEPS_TRACK)}
        type="button"
        aria-expanded={open}
        aria-label={askStepsLabel(line.words, open)}
        onClick={() => setOpen((was) => !was)}
        className={uiClass("line", { hover: "words" }, PRESS_CLASS)}
      >
        {words}
        <Symbol
          name="expand"
          size="small"
          className={`fr:motion-safe:transition-transform ${open ? "fr:rotate-180" : ""}`}
        />
      </button>
      {open ? (
        <ul className={uiClass("steps", {}, "fr:m-0 fr:list-none")}>
          {line.rows.map((row, index) => (
            <li key={row.kind}>
              <ReadStep
                icon={
                  <span className={uiClass("symbol")}>
                    <Symbol name={ASK_STEP_SYMBOLS[row.kind]} size="small" />
                  </span>
                }
                words={row.words}
                failed={row.failed}
                last={index === line.rows.length - 1}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
