"use client";

import { FaceStack } from "../face-stack/face-stack.web";
import { Face } from "../face/face.web";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import type { ThreadSummaryLook } from "./thread-summary.look";
import type { ThreadSummaryProps } from "./thread-summary.model";

const uiClass = webLook<ThreadSummaryLook>("thread-summary");
const PRESS_CLASS = `fr:cursor-pointer ${REACH_CLASS} ${FOCUS_CLASS}`;

/** The replies a message started. A press opens them beside the page. */
export function ThreadSummary({
  faces,
  count,
  last,
  own = false,
  onClick,
}: ThreadSummaryProps & { onClick: () => void }) {
  return (
    <button
      {...pressAttributes("Thread summary")}
      type="button"
      onClick={onClick}
      className={uiClass(
        "frame",
        { side: own ? "own" : undefined, hover: "fill", press: "fill" },
        PRESS_CLASS,
      )}
    >
      {/* Who answered is shown, not read: the count names the button. */}
      <span aria-hidden="true">
        <FaceStack>
          {faces.map(({ id, ...face }) => (
            <Face key={id} {...face} size="small" />
          ))}
        </FaceStack>
      </span>
      <span className={uiClass("words", {}, "fr:truncate")}>
        <span className={uiClass("count")}>{count}</span>
        {last ? ` ${last}` : null}
      </span>
    </button>
  );
}
