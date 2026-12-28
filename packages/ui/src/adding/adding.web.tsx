import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { Glyph } from "../glyph/glyph.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import type { AddingLook } from "./adding.look";
import type { AddingProps, AddMoreProps } from "./adding.model";

const uiClass = webLook<AddingLook>("adding");

/** What adds one more to a list. The press around it is the caller's. */
export function Adding({ words }: AddingProps) {
  return (
    <span className={uiClass("frame")}>
      <Glyph name="plus" tone="page" />
      <span className={uiClass("words")}>{words}</span>
    </span>
  );
}

const PRESS_CLASS = `fr:cursor-pointer fr:border-0 fr:bg-transparent fr:py-0 fr:pl-0 fr:text-left fr:font-sans fr:transition-opacity ${FOCUS_CLASS} ${REACH_CLASS}`;

/** What adds one more to a list being written, under it: "+ Add a decision". */
export function AddMore({ track, words, onPress }: AddMoreProps) {
  return (
    <button
      type="button"
      {...pressAttributes(track)}
      onClick={onPress}
      className={uiClass(
        "press",
        { hover: "over", press: "down" },
        PRESS_CLASS,
      )}
    >
      <Adding words={words} />
    </button>
  );
}
