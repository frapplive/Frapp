"use client";

import type { ComponentPropsWithRef } from "react";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { RowArrow } from "../row/row.web";
import { Symbol } from "../symbol/symbol.web";
import type { ScheduledCountLook } from "./scheduled-count.look";
import {
  scheduledCountSaid,
  type ScheduledCountProps,
} from "./scheduled-count.model";

export { scheduledMenu, scheduledRow } from "./scheduled-count.model";

const uiClass = webLook<ScheduledCountLook>("scheduled-count");
const PLACE_CLASS = `fr:cursor-pointer fr:rounded-bar fr:text-left ${FOCUS_CLASS} ${REACH_CLASS}`;

/**
 * What is scheduled here, over the box. The rest of its props are what a
 * popover's trigger is given.
 */
export function ScheduledCount({
  label,
  failed,
  onOpen,
  ...rest
}: ScheduledCountProps &
  Omit<ComponentPropsWithRef<"button">, "className" | "type" | "children">) {
  const { words, spoken, symbol } = scheduledCountSaid({ label, failed });
  return (
    <button
      type="button"
      onClick={onOpen}
      {...rest}
      {...pressAttributes("Scheduled messages")}
      aria-label={spoken}
      className={uiClass("row", { hover: "words" }, PLACE_CLASS)}
    >
      <span
        className={uiClass("mark", { mark: failed > 0 ? "bad" : undefined })}
      >
        <Symbol name={symbol} size="small" />
      </span>
      <span className={uiClass("words")}>{words}</span>
      <RowArrow />
    </button>
  );
}
