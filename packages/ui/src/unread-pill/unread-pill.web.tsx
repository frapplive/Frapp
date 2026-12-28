"use client";

import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { UnreadPillLook } from "./unread-pill.look";
import {
  UNREAD_PILL_PRESS,
  unreadPillDrawn,
  type UnreadPillProps,
} from "./unread-pill.model";

const uiClass = webLook<UnreadPillLook>("unread-pill");
const PRESS_CLASS = `fr:cursor-pointer fr:whitespace-nowrap ${REACH_CLASS} ${FOCUS_CLASS}`;

/** Goes to the nearest unread row that way. Its list places it. */
export function UnreadPill({
  side,
  onClick,
}: UnreadPillProps & { onClick: () => void }) {
  const { symbol, words } = unreadPillDrawn(side);
  return (
    <button
      {...pressAttributes(UNREAD_PILL_PRESS)}
      type="button"
      onClick={onClick}
      className={uiClass("pill", { hover: "fill", press: "fill" }, PRESS_CLASS)}
    >
      <Symbol name={symbol} size="small" />
      <span className={uiClass("words")}>{words}</span>
    </button>
  );
}
