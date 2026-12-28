"use client";

import { useId } from "react";
import { ChoiceMark } from "../choice-mark/choice-mark.web";
import { EmojiText } from "../emoji/emoji.web";
import { FOCUS_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { ProgressBar } from "../progress/progress.web";
import { Symbol } from "../symbol/symbol.web";
import type { ChatChoiceLook } from "./chat-choice.look";
import {
  type ChatChoiceProps,
  type ChatChoicesProps,
  CHOICE_MARK,
  CHOICE_TRACK,
  choiceBar,
  choicePicks,
  isTicked,
} from "./chat-choice.model";

const uiClass = webLook<ChatChoiceLook>("chat-choice");
const ROW_CLASS = `fr:-mx-2 fr:cursor-pointer fr:text-left fr:disabled:cursor-default ${FOCUS_CLASS}`;
const GROUP = { one: "radiogroup", any: "group", take: "group" } as const;
const ROLE = { one: "radio", any: "checkbox", take: undefined } as const;

/** A card's rows, named by its title (`titledBy`). */
export function ChatChoices({
  pick,
  titledBy,
  children,
}: ChatChoicesProps & { titledBy: string }) {
  return (
    <div
      role={GROUP[pick]}
      aria-labelledby={titledBy}
      className={uiClass("all")}
    >
      {children}
    </div>
  );
}

/**
 * One answer to a card: its mark, its words, what it stands at and its share.
 * Each is a tab stop of its own, with no arrow keys between them, because a
 * press is the answer.
 */
export function ChatChoice({
  toldBy,
  onClick,
  ...props
}: ChatChoiceProps & {
  /** The line that says why nothing can be answered. */
  toldBy?: string;
  onClick: () => void;
}) {
  const { pick, label, count, held, off, says, spoken, names } = props;
  const spokenId = useId();
  const shape = CHOICE_MARK[pick];
  const bar = choiceBar(props);
  return (
    <>
      <button
        type="button"
        {...pressAttributes(CHOICE_TRACK[pick])}
        role={ROLE[pick]}
        aria-checked={shape ? held : undefined}
        aria-pressed={shape ? undefined : held}
        aria-label={says}
        aria-describedby={spoken ? spokenId : toldBy}
        disabled={off}
        onClick={onClick}
        className={uiClass("row", { hover: "fill", press: "fill" }, ROW_CLASS)}
      >
        <span className={uiClass("line")}>
          {shape ? (
            <span className={uiClass("mark")}>
              <ChoiceMark shape={shape} checked={held} disabled={off} />
            </span>
          ) : null}
          <span className={uiClass("named")}>
            <span
              className={uiClass("label", choicePicks(props), "fr:break-words")}
            >
              <EmojiText text={label} />
            </span>
            {isTicked(props) ? (
              <span className={uiClass("mark")}>
                <Symbol name="check" size="small" />
              </span>
            ) : null}
          </span>
          <span className={uiClass("count", {}, "fr:tabular-nums")}>
            {count}
          </span>
        </span>
        {bar ? <ProgressBar {...bar} /> : null}
      </button>
      {spoken ? (
        <span id={spokenId} className="fr:sr-only">
          {spoken}
        </span>
      ) : null}
      {names ? (
        <p className={uiClass("names", {}, "fr:line-clamp-2 fr:break-words")}>
          <EmojiText text={names} />
        </p>
      ) : null}
    </>
  );
}
