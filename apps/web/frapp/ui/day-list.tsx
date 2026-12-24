"use client";

import type { ReactNode } from "react";
import { cn } from "./cn";
import type { MenuEntries } from "./menu";
import { EVENT_COLOR_CLASSES, type EventColor } from "./chip";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { HoverWord } from "./hover-word";
import { pressAttributes } from "./press-name";
import { Group, Row } from "./row";
import { S } from "./symbol";

/**
 * A list of days (R2Schedule, R15Required): each day's name and date in a
 * column before its rows, the rows in one group. Calendar's Schedule is the
 * first; any list that files things by day (a member's Hours, Points) can
 * take it.
 *
 * At the narrowest pane (576) the column still leaves the rows 400. In a
 * phone's window the day is one line over its rows instead (#9000).
 */
export function DayList({
  label,
  className,
  children,
}: {
  /** What the days are, for a screen reader: "Schedule". */
  label: string;
  className?: string;
  /** `DaySection`s. */
  children: ReactNode;
}) {
  return (
    <div
      aria-label={label}
      className={cn("fr:flex fr:flex-col fr:gap-5", className)}
    >
      {children}
    </div>
  );
}

export function DaySection({
  heading,
  date,
  current = false,
  above,
  children,
}: {
  /** "Today", "Saturday". */
  heading: string;
  /** "Thursday, December 3", "December 5", or nothing. */
  date?: string;
  /** Today: its name in the chapter's colour (R2Schedule). */
  current?: boolean;
  /** A quiet line above the rows: a birthday (R2Schedule). */
  above?: ReactNode;
  /** The day's rows, or an `EmptyLine`. */
  children: ReactNode;
}) {
  return (
    <section aria-label={date ? `${heading}, ${date}` : heading}>
      <div className="fr:flex fr:max-rail:flex-col fr:max-rail:gap-1.5">
        <div className="fr:w-day-column fr:shrink-0 fr:pt-3 fr:max-rail:flex fr:max-rail:w-auto fr:max-rail:items-baseline fr:max-rail:gap-2 fr:max-rail:pt-0">
          <p
            className={cn(
              "fr:m-0 fr:text-label fr:font-semibold",
              current ? "fr:text-accent-text" : "fr:text-text",
            )}
          >
            {heading}
          </p>
          {date ? (
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">{date}</p>
          ) : null}
        </div>
        <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-2">
          {above}
          {children}
        </div>
      </div>
    </section>
  );
}

/** A day's rows on one surface. */
export function DayGroup({ children }: { children: ReactNode }) {
  return <Group>{children}</Group>;
}

/**
 * One row of a day: a `Row` whose lead is the time in a column, with the
 * event type's colour as a rail down the row's edge; a task leads with its
 * circle instead (`lead`). It opens its thing as any `Row` does.
 */
export function TimeRow({
  time,
  timeInMeta = true,
  color,
  lead,
  title,
  meta,
  trailing,
  href,
  onOpen,
  outline = null,
  outlineWord,
  menu,
  menuLabel,
  current = false,
}: {
  /** "7:00 PM", "All day". Left out for a task, which leads with `lead`. */
  time?: string;
  /**
   * `meta` opens with the time itself ("7:00 – 9:00 PM · Library"). When it
   * doesn't ("Minutes posted"), a phone's window puts the time before it.
   */
  timeInMeta?: boolean;
  /** The event type's colour; `null` draws the rail in the line's grey. */
  color?: EventColor | null;
  lead?: ReactNode;
  title: string;
  meta?: string;
  trailing?: ReactNode;
  href?: string;
  onOpen?: () => void;
  /**
   * On now (green outline and wash) or starting soon (a plain outline): a
   * sign, not words (Paul, 2026-12-14).
   */
  outline?: "live" | "soon" | null;
  /** The outline's meaning, read to a screen reader after the title. */
  outlineWord?: string;
  /** Its right click, as `Row`'s (#7897, #8003). */
  menu?: MenuEntries;
  menuLabel?: string;
  /** Its thing is the one open beside the list (#8003). */
  current?: boolean;
}) {
  return (
    <Row
      className={cn(
        outline === "live" &&
          "fr:bg-ok-wash fr:ring-1 fr:ring-inset fr:ring-ok-edge",
        outline === "soon" && "fr:ring-1 fr:ring-inset fr:ring-line-strong",
      )}
      menu={menu}
      menuLabel={menuLabel}
      current={current}
      lead={
        time !== undefined ? (
          <>
            {/* Absolute against the row, whose box is the positioned one. */}
            <i
              aria-hidden="true"
              className={cn(
                "fr:absolute fr:top-2 fr:bottom-2 fr:left-0 fr:block fr:w-rail fr:rounded-full",
                color ? EVENT_COLOR_CLASSES[color] : "fr:bg-line-strong",
              )}
            />
            {/* Left out in a phone's window, where the name needs the room: the
                meta line says it there (#9000). */}
            <span className="fr:w-time-column fr:max-rail:hidden fr:text-label fr:font-semibold fr:text-text fr:tabular-nums">
              {time}
            </span>
          </>
        ) : (
          lead
        )
      }
      title={
        outline && outlineWord ? (
          <>
            {title}
            <span className="fr:sr-only">, {outlineWord}</span>
          </>
        ) : (
          title
        )
      }
      meta={
        time !== undefined && !timeInMeta ? (
          <>
            <span className="fr:hidden fr:max-rail:inline">
              {time}
              {meta ? " · " : null}
            </span>
            {meta}
          </>
        ) : (
          meta
        )
      }
      trailing={trailing}
      href={href}
      onOpen={onOpen}
    />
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
