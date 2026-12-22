"use client";

import { useId, type ReactNode } from "react";
import {
  MARK_BOX_CLASS,
  MARK_EMPTY_CLASS,
  MARK_TICKED_CLASS,
  MarkTick,
} from "./choice-mark";
import { cn } from "./cn";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { pressAttributes, wordsOf } from "./press-name";

/**
 * A checkbox: one thing agreed to or picked, with its words beside it (the
 * boards' `.ck.sq`). Empty is a ring; ticked is the main button's white with
 * a dark tick, never the chapter's colour, because a tick here is an answer
 * given, not a thing that is on. The look is `ChoiceMark`'s, from
 * `choice-mark.tsx`, so a poll's square mark and this box are one drawing.
 *
 * It is the browser's own checkbox drawn by hand, so the keyboard, a form
 * and a screen reader get the real control. The words are its label: a
 * press on them ticks it, and a link among them still opens.
 */
const BOX_BASE_CLASS =
  "fr:peer fr:cursor-pointer fr:appearance-none fr:rounded-mark fr:transition-colors fr:disabled:cursor-default fr:disabled:opacity-disabled";

export function Checkbox({
  checked,
  onCheckedChange,
  disabled = false,
  children,
  track,
  className,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  /** The words it answers, as its label. */
  children: ReactNode;
  /** Its recorded name when its words are built at runtime (`press-name.ts`). */
  track?: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div
      // On the row, so a press on the box or on its words carries it.
      {...pressAttributes(track ?? wordsOf(children))}
      className={cn("fr:flex fr:items-start fr:gap-3", className)}
    >
      {/* The box sits on the first line of its words, whatever they wrap to. */}
      <span className="fr:relative fr:mt-px fr:flex fr:size-icon fr:shrink-0">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onCheckedChange(event.target.checked)}
          className={cn(
            MARK_BOX_CLASS,
            BOX_BASE_CLASS,
            checked ? MARK_TICKED_CLASS : MARK_EMPTY_CLASS,
            FOCUS_CLASS,
            REACH_CLASS,
          )}
        />
        {checked ? (
          <MarkTick className="fr:pointer-events-none fr:absolute fr:inset-0 fr:m-auto" />
        ) : null}
      </span>
      <label htmlFor={id} className="fr:cursor-pointer fr:text-body">
        {children}
      </label>
    </div>
  );
}
