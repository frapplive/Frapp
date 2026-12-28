"use client";

import type { PaperBox } from "@repo/hooks/paper-box";
import { FOCUS_INSIDE_CLASS, FOCUS_ON_PAPER_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import type { BoxLook } from "./box.look";
import { DRAWN, type BoxProps } from "./box.model";

const uiClass = webLook<BoxLook>("box");

/** A box to tick. What a tick does is the caller's, whose press lies over it. */
export function TickBox({ state, size, on }: BoxProps) {
  return (
    <span aria-hidden="true" className={uiClass("frame", { size })}>
      <svg viewBox={DRAWN.view} fill="none">
        <path
          d={DRAWN.line}
          strokeWidth={DRAWN.lineWidth}
          strokeLinecap="round"
          strokeDasharray={state === "free" ? DRAWN.dashes : undefined}
          className={uiClass("line", { on })}
        />
        {state === "done" ? (
          <path
            d={DRAWN.tick}
            strokeWidth={DRAWN.tickWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={uiClass("tick", { on })}
          />
        ) : null}
      </svg>
    </span>
  );
}

const OVER_CLASS =
  "fr:absolute fr:left-0 fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0 fr:disabled:cursor-default";

/** How far a box's press reaches, and the ring that shows there. */
const OVER_CLASSES = {
  side: `${OVER_CLASS} fr:inset-y-0 fr:w-task-stub fr:rounded-l-group ${FOCUS_ON_PAPER_CLASS}`,
  small: `${OVER_CLASS} fr:inset-y-0 fr:w-task-stub-small fr:rounded-l-control ${FOCUS_ON_PAPER_CLASS}`,
  corner: `${OVER_CLASS} fr:top-0 fr:size-task-stub fr:rounded-pane ${FOCUS_ON_PAPER_CLASS}`,
  row: `${OVER_CLASS} fr:inset-0 fr:rounded-control ${FOCUS_INSIDE_CLASS}`,
} as const;

/**
 * The press over a card's box: all of its cream end, or the corner of an
 * opened one's; or the whole of a step.
 */
export function BoxPress({
  box,
  over = "side",
}: {
  box: PaperBox;
  over?: keyof typeof OVER_CLASSES;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={box.done}
      disabled={box.held}
      aria-label={box.label}
      {...pressAttributes(box.track)}
      onClick={box.onPress}
      className={OVER_CLASSES[over]}
    />
  );
}
