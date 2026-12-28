"use client";

import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { Glyph } from "../glyph/glyph.web";
import { HoverWord } from "../hover-word/hover-word.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import type { ChoiceMarkLook } from "./choice-mark.look";
import {
  choiceMarkPicks,
  type ChoiceMarkProps,
  type CircleButtonProps,
} from "./choice-mark.model";

const uiClass = webLook<ChoiceMarkLook>("choice-mark");

/** The mark before a choice. The row it is in takes the press, and says it. */
export function ChoiceMark(props: ChoiceMarkProps) {
  return (
    <span
      aria-hidden="true"
      className={uiClass(
        "frame",
        choiceMarkPicks(props),
        "fr:transition-colors",
      )}
    >
      {props.checked ? <Glyph name="check" tone="ink" size="small" /> : null}
    </span>
  );
}

/**
 * The round mark as a press. Raised over the row's or the card's stretched
 * target, so the press is the circle's. A double click is one press: the row
 * may have left after the first, with another now under it.
 */
export function CircleButton({
  word,
  label,
  track,
  overdue,
  done = false,
  disabled,
  onPress,
}: CircleButtonProps & {
  /** What a press does, on hover: no thing's name in it. */
  word: string;
}) {
  return (
    <HoverWord word={word}>
      <button
        {...pressAttributes(track)}
        type="button"
        aria-label={label}
        disabled={disabled}
        className={`fr:relative fr:z-sticky fr:grid fr:shrink-0 fr:cursor-pointer fr:place-items-center fr:rounded-full fr:border-0 fr:bg-transparent fr:p-0 ${FOCUS_CLASS} ${REACH_CLASS}`}
        onClick={(event) => {
          if (event.detail < 2) onPress();
        }}
      >
        <ChoiceMark shape="round" checked={done} late={overdue} />
      </button>
    </HoverWord>
  );
}
