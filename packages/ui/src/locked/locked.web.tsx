"use client";

import { useFieldControl } from "../field-control/field-control.web";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { HoverWord } from "../hover-word/hover-word.web";
import { webLook } from "../look/web";
import { useOnPlate } from "../stands-on/stands-on";
import { Symbol } from "../symbol/symbol.web";
import { LockMark } from "../word-mark/word-mark.web";
import { usePageLocked } from "./locked-here";
import type { LockedLook } from "./locked.look";
import {
  type LockedValueProps,
  type ViewOnlyProps,
  viewOnlySays,
} from "./locked.model";

export { LockedHere, useLock } from "./locked-here";

const uiClass = webLook<LockedLook>("locked");

const VIEW_ONLY_CLASS = `fr:inline-flex fr:shrink-0 fr:cursor-default fr:rounded-chip ${FOCUS_CLASS} ${REACH_CLASS}`;

/**
 * "View only" with the lock: on a section header (its `action`) or a page
 * header, for a part of a page the viewer can read but not change.
 */
export function ViewOnly(props: ViewOnlyProps) {
  const { words, reason, name } = viewOnlySays(props);
  if (usePageLocked()) return null;
  return (
    <HoverWord word={reason}>
      <button
        type="button"
        aria-label={name}
        className={uiClass("viewOnly", {}, VIEW_ONLY_CLASS)}
      >
        <Symbol name="lock" size="small" className="fr:text-text-faint" />
        <span className={uiClass("viewWords")}>{words}</span>
      </button>
    </HoverWord>
  );
}

/** A value as a fact, in place of the control the viewer can't use. */
export function LockedValue({ children, why, tone }: LockedValueProps) {
  // Inside a `Field`, the label names the fact for a screen reader: the
  // label element can't point at a value that isn't a control.
  const field = useFieldControl();
  const side = useOnPlate() ?? undefined;
  const picks = { tone: tone === "body" ? tone : undefined, side } as const;
  return (
    <span
      role={field ? "group" : undefined}
      aria-labelledby={field ? field.labelId : undefined}
      className={uiClass("value", {}, "fr:inline-flex fr:min-w-0")}
    >
      <span className={uiClass("words", picks, "fr:min-w-0 fr:truncate")}>
        {children}
      </span>
      <LockMark why={why} />
    </span>
  );
}
