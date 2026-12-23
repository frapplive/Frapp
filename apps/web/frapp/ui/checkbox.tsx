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
  "fr:peer fr:cursor-pointer fr:appearance-none fr:transition-colors fr:disabled:cursor-default fr:disabled:opacity-disabled";

export function Checkbox({
  checked,
  onCheckedChange,
  disabled = false,
  children,
  boxAt = "start",
  track,
  className,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  /** The words it answers, as its label. */
  children: ReactNode;
  /**
   * `end` for a row of a list people are picked from: the words fill the
   * row, a face before a name, and the box sits at the row's end.
   */
  boxAt?: "start" | "end";
  /** Its recorded name when its words are built at runtime (`press-name.ts`). */
  track?: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div
      // On the row, so a press on the box or on its words carries it.
      {...pressAttributes(track ?? wordsOf(children))}
      className={cn(
        "fr:flex fr:gap-3",
        boxAt === "end"
          ? "fr:flex-row-reverse fr:items-center"
          : "fr:items-start",
        className,
      )}
    >
      {/* The box sits on the first line of its words, whatever they wrap to. */}
      <span
        className={cn(
          "fr:relative fr:flex fr:size-icon fr:shrink-0",
          boxAt === "start" && "fr:mt-px",
        )}
      >
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onCheckedChange(event.target.checked)}
          className={cn(
            MARK_BOX_CLASS,
            BOX_BASE_CLASS,
            "fr:rounded-mark",
            checked ? MARK_TICKED_CLASS : MARK_EMPTY_CLASS,
            FOCUS_CLASS,
            REACH_CLASS,
          )}
        />
        {checked ? (
          <MarkTick className="fr:pointer-events-none fr:absolute fr:inset-0 fr:m-auto" />
        ) : null}
      </span>
      <label
        htmlFor={id}
        className={cn(
          "fr:cursor-pointer fr:text-body",
          boxAt === "end" && "fr:min-w-0 fr:flex-1",
        )}
      >
        {children}
      </label>
    </div>
  );
}

/**
 * One answer of several where only one is picked: the browser's own radio,
 * drawn as `ChoiceMark`'s round mark, with its words as its label. Give
 * the answers one `name`, inside a `role="radiogroup"` with a name. First
 * needed by the invite's base role (#8315), over the roles' ticks.
 */
export function Radio({
  name,
  checked,
  onPick,
  children,
  className,
}: {
  name: string;
  checked: boolean;
  onPick: () => void;
  /** The words it answers, as its label. */
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("fr:flex fr:items-start fr:gap-3", className)}>
      <span className="fr:relative fr:mt-px fr:flex fr:size-icon fr:shrink-0">
        <input
          id={id}
          type="radio"
          name={name}
          checked={checked}
          onChange={(event) => {
            if (event.target.checked) onPick();
          }}
          className={cn(
            MARK_BOX_CLASS,
            BOX_BASE_CLASS,
            "fr:rounded-full",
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
