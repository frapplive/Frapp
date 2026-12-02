"use client";

import { Check } from "lucide-react";
import { useId, type ReactNode } from "react";
import { cn } from "./cn";
import { FOCUS_CLASS } from "./focus";

/**
 * A checkbox: one thing agreed to or picked, with its words beside it (the
 * boards' `.ck.sq`). Empty is a ring; ticked is the main button's white with
 * a dark tick, never the chapter's colour, because a tick here is an answer
 * given, not a thing that is on.
 *
 * It is the browser's own checkbox drawn by hand, so the keyboard, a form
 * and a screen reader get the real control. The words are its label: a
 * press on them ticks it, and a link among them still opens.
 */
const BOX_BASE_CLASS =
  "fr:peer fr:size-icon fr:shrink-0 fr:cursor-pointer fr:appearance-none fr:rounded-mark fr:border-2 fr:transition-colors fr:disabled:cursor-default fr:disabled:opacity-disabled";

const BOX_EMPTY_CLASS = "fr:border-control-mark fr:bg-transparent";
const BOX_TICKED_CLASS = "fr:border-main-button fr:bg-main-button";

export function Checkbox({
  checked,
  onCheckedChange,
  disabled = false,
  children,
  className,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  /** The words it answers, as its label. */
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("fr:flex fr:items-start fr:gap-3", className)}>
      {/* The box sits on the first line of its words, whatever they wrap to. */}
      <span className="fr:relative fr:mt-px fr:flex fr:size-icon fr:shrink-0">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onCheckedChange(event.target.checked)}
          className={cn(
            BOX_BASE_CLASS,
            checked ? BOX_TICKED_CLASS : BOX_EMPTY_CLASS,
            FOCUS_CLASS,
          )}
        />
        {checked ? (
          <Check
            aria-hidden="true"
            strokeWidth={3}
            className="fr:pointer-events-none fr:absolute fr:inset-0 fr:m-auto fr:size-icon-small fr:text-on-main-button"
          />
        ) : null}
      </span>
      <label htmlFor={id} className="fr:cursor-pointer fr:text-body">
        {children}
      </label>
    </div>
  );
}
