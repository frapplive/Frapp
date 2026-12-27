import { EmojiText } from "../emoji/emoji.web";
import { FOCUS_CLASS, goThenKeepFocus, REACH_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { ChipLook } from "./chip.look";
import { chipPicks, type ChipProps, chipTint, removeTrack } from "./chip.model";

const uiClass = webLook<ChipLook>("chip");

/** It stands in a line of words as in a row of chips. */
const PLACE_CLASS = "fr:inline-flex";
const PRESS_CLASS = `${PLACE_CLASS} fr:cursor-pointer fr:transition-colors ${FOCUS_CLASS} ${REACH_CLASS}`;

/**
 * The cross is drawn one symbol big (20) inside a 26 chip, under the smallest
 * control. It takes the tree's reach (`REACH_CLASS`): across the touch size
 * (44) where the pointer is a finger, and here across the smallest control's
 * size (32) where it is not. Centered on the cross, the 44 stands 9 above and
 * below the chip and 6 past its right edge, so a row of chips that wraps
 * leaves that much room under a coarse pointer (the New message "To" line),
 * and the box takes nothing meant for the next chip's cross or the field
 * after it.
 */
const REMOVE_CLASS = `fr:cursor-pointer fr:text-text-muted fr:transition-colors fr:hover:bg-fill-active fr:hover:text-text fr:before:size-control-small ${REACH_CLASS} ${FOCUS_CLASS}`;

export function Chip(props: ChipProps) {
  const { about, label, count, lead, onPress, pressed, offer, track } = props;
  const { presses, frame } = chipPicks(props);
  const paint = chipTint(props);
  // Read as separate words: the gap alone draws the space.
  const said = (
    <>
      {lead}
      {about ? <span className={uiClass("about")}>{about}</span> : null}
      {about ? " " : null}
      <span
        className={uiClass("label", { tone: frame.tone }, "fr:truncate")}
        style={paint?.words}
      >
        <EmojiText text={label} />
      </span>
      {typeof count === "number" ? (
        <>
          {" "}
          <span className={uiClass("count")}>{count}</span>
        </>
      ) : null}
    </>
  );
  if (onPress && presses) {
    return (
      <button
        {...pressAttributes(track)}
        type="button"
        aria-pressed={pressed}
        onClick={
          offer
            ? (event) => goThenKeepFocus(event.currentTarget, onPress)
            : onPress
        }
        className={uiClass(
          "frame",
          frame,
          pressed
            ? PRESS_CLASS
            : `${PRESS_CLASS} fr:hover:bg-fill-control-hover`,
        )}
      >
        {said}
        {offer ? (
          <>
            {" "}
            <span className={uiClass("offer")}>{offer}</span>
          </>
        ) : null}
      </button>
    );
  }
  const { onRemove, removeLabel } = props;
  return (
    <span className={uiClass("frame", frame, PLACE_CLASS)} style={paint?.edge}>
      {said}
      {onRemove ? (
        <button
          {...pressAttributes(removeTrack(track))}
          type="button"
          aria-label={removeLabel}
          onClick={(event) => goThenKeepFocus(event.currentTarget, onRemove)}
          className={uiClass("remove", {}, REMOVE_CLASS)}
        >
          <Symbol name="close" size="small" />
        </button>
      ) : null}
    </span>
  );
}
