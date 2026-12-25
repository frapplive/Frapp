"use client";

import type { ReactNode } from "react";
import { cn } from "./cn";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { HoverWord } from "./hover-word";
import { pressAttributes } from "./press-name";
import { S } from "./symbol";

/**
 * A name over what is under it, in a list of days or beside one: a day's with
 * its date ("Saturday  December 26"), or a section's with how many.
 */
export function DayHeading({
  heading,
  after,
  action,
}: {
  /** "Today", "Saturday". */
  heading: string;
  /** "Thursday, December 3", "December 5", a count, or nothing. */
  after?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="fr:flex fr:items-baseline fr:gap-2">
      <h2 className="fr:m-0 fr:text-title fr:font-bold">{heading}</h2>
      {after ? (
        <p className="fr:m-0 fr:text-label fr:text-text-muted">{after}</p>
      ) : null}
      {action ? <div className="fr:ml-auto fr:flex">{action}</div> : null}
    </div>
  );
}

/** One day: its name and date over what is on it. */
export function DaySection({
  heading,
  date,
  children,
}: {
  heading: string;
  date?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={date ? `${heading}, ${date}` : heading}
      className="fr:flex fr:flex-col fr:gap-2.5"
    >
      <DayHeading heading={heading} after={date} />
      {children}
    </section>
  );
}

/**
 * A task's circle: empty while it is open (R2Schedule). Red once it is
 * late; brighter for one due today, so today's tasks stand out from the
 * days ahead without a word (a status never takes the chapter accent).
 * Ticked once it is done, in a checkbox's ticked look (`ui/checkbox.tsx`).
 */
export function TaskCircle({
  overdue = false,
  today = false,
  done = false,
}: {
  overdue?: boolean;
  today?: boolean;
  done?: boolean;
}) {
  if (done) {
    return (
      <i
        aria-hidden="true"
        className="fr:grid fr:size-icon fr:place-items-center fr:rounded-full fr:border-2 fr:border-main-button fr:bg-main-button"
      >
        <S.check
          strokeWidth={3}
          className="fr:size-icon-small fr:text-on-main-button"
        />
      </i>
    );
  }
  return (
    <i
      aria-hidden="true"
      className={cn(
        "fr:block fr:size-icon fr:rounded-full fr:border-2",
        overdue
          ? "fr:border-bad"
          : today
            ? "fr:border-text"
            : "fr:border-control-mark",
      )}
    />
  );
}

/**
 * The circle as a press (R2Schedule's circle): Mark done on one's own task,
 * Mark joined on a board's card. Raised over the row's or the card's
 * stretched target, so the press is the circle's. A double click is one
 * press: the row may have left after the first, with another now under it.
 */
export function CircleButton({
  word,
  label,
  track,
  overdue,
  done,
  disabled,
  onPress,
}: {
  /** What a press does, on hover. */
  word: string;
  /** The same with whose or which it is, for a screen reader. */
  label: string;
  /** The name its presses are recorded under. */
  track: string;
  overdue?: boolean;
  done?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <HoverWord word={word}>
      <button
        {...pressAttributes(track)}
        type="button"
        aria-label={label}
        disabled={disabled}
        className={cn(
          "fr:relative fr:z-sticky fr:grid fr:shrink-0 fr:cursor-pointer fr:place-items-center fr:rounded-full fr:border-0 fr:bg-transparent fr:p-0",
          FOCUS_CLASS,
          REACH_CLASS,
        )}
        onClick={(event) => {
          if (event.detail < 2) onPress();
        }}
      >
        <TaskCircle overdue={overdue} done={done} />
      </button>
    </HoverWord>
  );
}
