"use client";

import { useId } from "react";
import { FOCUS_CLASS } from "../focus/focus.web";
import { useGreyedReason } from "../greyed-reason/greyed-reason.web";
import { HoverWord } from "../hover-word/hover-word.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import type { TakeLook } from "./take.look";
import { type CardTake, takePicks, type TakeProps } from "./take.model";

export type { CardTake };

const uiClass = webLook<TakeLook>("take");

/** A card's button. The press that lies over it is the caller's, and says it. */
export function Take(props: TakeProps) {
  const { tone, button } = takePicks(props);
  return (
    <span aria-hidden="true" className={uiClass("frame", { tone, button })}>
      <span className={uiClass("word", { tone })}>{props.word}</span>
    </span>
  );
}

/** Over the button, and from it to the card's own edges, above and below. */
const OVER_CLASS = `fr:absolute fr:inset-y-0 fr:right-3.5 fr:w-task-take fr:cursor-pointer fr:rounded-control fr:border-0 fr:bg-transparent fr:p-0 fr:aria-disabled:cursor-default ${FOCUS_CLASS}`;

/** The press over a card's gold button and the reason a greyed one gives. */
export function TakePress({
  take: { track, label, unmet, pending, onPress },
}: {
  take: CardTake;
}) {
  const reasonId = useId();
  const saying = useGreyedReason(unmet);
  return (
    <>
      <HoverWord
        word={unmet}
        open={saying.open}
        onOpenChange={saying.onOpenChange}
        steady
      >
        <button
          type="button"
          {...pressAttributes(track, unmet ? "greyed" : undefined)}
          aria-label={label}
          aria-disabled={unmet || pending ? true : undefined}
          aria-busy={pending || undefined}
          aria-describedby={unmet && !saying.open ? reasonId : undefined}
          onPointerDown={saying.pressed}
          onClick={() => {
            if (unmet) saying.say();
            else if (!pending) onPress();
          }}
          className={OVER_CLASS}
        />
      </HoverWord>
      {unmet ? (
        <span id={reasonId} className="fr:sr-only">
          {unmet}
        </span>
      ) : null}
    </>
  );
}
