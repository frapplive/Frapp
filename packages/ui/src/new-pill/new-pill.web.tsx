"use client";

import { FOCUS_INSIDE_CLASS, REACH_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { NewPillLook } from "./new-pill.look";
import { newPillDrawn, type NewPillProps } from "./new-pill.model";

const uiClass = webLook<NewPillLook>("new-pill");
const PRESS_CLASS = `fr:cursor-pointer fr:whitespace-nowrap ${FOCUS_INSIDE_CLASS} ${REACH_CLASS}`;
const LIVE = { hover: "fill", press: "fill" } as const;

/** How many new messages there are and where, and Mark as read. */
export function NewPill({
  onJump,
  onMarkRead,
  ...props
}: NewPillProps & { onJump: () => void; onMarkRead: () => void }) {
  const { jump, read } = newPillDrawn(props);
  return (
    <div className={uiClass("frame")}>
      <button
        {...pressAttributes(jump.track)}
        type="button"
        aria-label={jump.says}
        onClick={onJump}
        className={uiClass("press", LIVE, PRESS_CLASS)}
      >
        <span className={uiClass("words")}>{jump.words}</span>
        <Symbol name={jump.symbol} size="small" className="fr:text-text" />
      </button>
      <span aria-hidden="true" className={uiClass("rule")} />
      <button
        {...pressAttributes(read.words)}
        type="button"
        onClick={onMarkRead}
        className={uiClass("press", LIVE, PRESS_CLASS)}
      >
        <span className={uiClass("words", { is: "quiet" })}>{read.words}</span>
      </button>
    </div>
  );
}
