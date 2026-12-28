"use client";

import { FOCUS_INSIDE_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { FoldLineLook } from "./fold-line.look";
import { foldSymbol, type FoldLineProps } from "./fold-line.model";

const uiClass = webLook<FoldLineLook>("fold-line");

/** A quiet line that shows or hides rows: Show 3 more, 2 reminders set. */
export function FoldLine({
  label,
  track,
  open,
  symbol = foldSymbol(open),
  small,
  onPress,
}: FoldLineProps) {
  const size = small ? "small" : undefined;
  return (
    <button
      {...pressAttributes(track)}
      type="button"
      aria-expanded={open}
      onClick={onPress}
      className={uiClass(
        "frame",
        { size, hover: "fill" },
        `fr:cursor-pointer fr:text-left ${FOCUS_INSIDE_CLASS}`,
      )}
    >
      <Symbol name={symbol} size="small" />
      <span className={uiClass("words", { size }, "fr:truncate")}>{label}</span>
    </button>
  );
}
