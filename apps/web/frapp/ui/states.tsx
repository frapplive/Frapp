"use client";

import { useHoldContent } from "./content-ready";
import type { ReactNode } from "react";
import { useErrorCardRecord } from "@repo/hooks/error-card-record";
import { canTryAgain, errorCopy } from "@repo/hooks/error-copy";
import { ERROR_CARD_WORDS } from "@repo/validation";
import { Button } from "./button";
import { cn } from "./cn";
import { S } from "./symbol";

/**
 * The empty line: one muted line where the rows would be, and at most one
 * quiet action after it. For what is gone, off, offline or not this person's,
 * a picker with nothing to pick, and one quiet section among others. A page or
 * a list with nothing in it yet is an `EmptyPlace`. Never a card, never a
 * paragraph. Inside a Group it reads as the group's only row.
 *
 * `waiting`: whether there is nothing isn't known yet, so a bar stands in the
 * line's own height instead of the words.
 */
export function EmptyLine({
  action,
  className,
  waiting = false,
  children,
}: {
  /** The first action, as a `LinkButton`: "Give a task". */
  action?: ReactNode;
  className?: string;
  waiting?: boolean;
  children: ReactNode;
}) {
  return (
    <p
      className={cn(
        "fr:m-0 fr:flex fr:flex-wrap fr:items-center fr:gap-x-2 fr:px-control-inset fr:py-3.5 fr:text-label fr:text-text-muted",
        className,
      )}
    >
      {waiting ? (
        <>
          <SkeletonLine />
          {/* The words' own height, so they land without moving anything. */}
          {"\u00a0"}
        </>
      ) : (
        <>
          {children}
          {action}
        </>
      )}
    </p>
  );
}

/**
 * The error card: the one place a card survives. It says in
 * plain words what happened and what to do, with one quiet button to try
 * again; never a status code or a server's message. A part of a page
 * that failed to load draws this where it would have been, so it never reads
 * as empty or zero.
 *
 * Hand it the failure (`error`) and it reads its line from the words both
 * apps share (`errorCopy`: no connection, signed out, your role can't, it
 * may have been deleted), and offers Try again only where trying again can
 * work (`canTryAgain`): a refusal is never offered a retry it would refuse
 * again. A screen that knows better passes its own `body`.
 */
export function ErrorCard({
  title = ERROR_CARD_WORDS.title,
  error,
  body,
  onRetry,
  retryLabel = ERROR_CARD_WORDS.retry,
  retrying = false,
  className,
}: {
  /** What failed, in the screen's words: "The directory didn't load". */
  title?: string;
  /** The failure itself, as the query or the mutation reports it. */
  error?: unknown;
  /** The screen's own line, in place of the failure's shared words. */
  body?: string | null;
  onRetry?: () => void;
  retryLabel?: string;
  /** The retry is in flight: the button dims in place. */
  retrying?: boolean;
  className?: string;
}) {
  useErrorCardRecord(error);
  const line = body ?? (error === undefined ? null : errorCopy(error));
  const retry = onRetry && (error === undefined || canTryAgain(error));
  return (
    <StateCard
      problem
      title={title}
      line={line}
      className={className}
      action={
        retry ? (
          <Button
            track="states: retry label"
            size="small"
            pending={retrying}
            onClick={onRetry}
          >
            {retryLabel}
          </Button>
        ) : null
      }
    />
  );
}

/**
 * The card alone, with nothing recorded: `ErrorCard` draws it, and so does
 * the page's frame, which the server sends with its cards hidden
 * (`frapp/shell/start-notes.tsx`).
 */
export function StateCard({
  problem = false,
  title,
  line,
  action,
  className,
}: {
  /** Something went wrong: the symbol, and said at once by a screen reader. */
  problem?: boolean;
  title: string;
  line?: string | null;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={problem ? "alert" : "status"}
      className={cn(
        "fr:flex fr:items-center fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-3",
        className,
      )}
    >
      {problem ? (
        <S.problem
          aria-hidden="true"
          className="fr:size-icon fr:shrink-0 fr:text-bad"
        />
      ) : null}
      <div className="fr:min-w-0 fr:flex-1">
        <div className="fr:text-body fr:font-medium fr:text-text">{title}</div>
        {line ? (
          <div className="fr:text-meta fr:text-text-muted">{line}</div>
        ) : null}
      </div>
      {action}
    </div>
  );
}

/**
 * Loading, in the shape of what loads: the same group, the same row
 * heights, a bar where each line of text will be. Still, not shimmering: the
 * new look has four motion classes and none of them is a loop.
 */
const SKELETON_WIDTH_CLASSES = {
  short: "fr:w-1/4",
  medium: "fr:w-2/5",
  long: "fr:w-3/5",
  full: "fr:w-full",
} as const;

export function SkeletonLine({
  width = "medium",
  size = "title",
  className,
}: {
  width?: keyof typeof SKELETON_WIDTH_CLASSES;
  /** Which line it stands for: a row's title or its meta line. */
  size?: "title" | "meta";
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "fr:block fr:rounded-bar fr:bg-fill-active",
        size === "title" ? "fr:h-2.5" : "fr:h-2",
        SKELETON_WIDTH_CLASSES[width],
        className,
      )}
    />
  );
}

/** A face that is loading: a row's, an officer's or a name card's. */
export function SkeletonFace({
  size = "medium",
}: {
  size?: keyof typeof SKELETON_FACE_CLASSES;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "fr:block fr:shrink-0 fr:rounded-full fr:bg-fill-active",
        SKELETON_FACE_CLASSES[size],
      )}
    />
  );
}

const SKELETON_FACE_CLASSES = {
  small: "fr:size-face-small",
  medium: "fr:size-face-medium",
  card: "fr:size-face-card",
  strip: "fr:size-face-strip",
} as const;

/** One bar in the middle of a line of words, holding that line's height. */
export function SkeletonWords({
  width,
  size = "title",
}: {
  width?: keyof typeof SKELETON_WIDTH_CLASSES;
  size?: keyof typeof SKELETON_WORDS_CLASSES;
}) {
  return (
    <span
      className={cn(
        "fr:flex fr:h-lh fr:items-center",
        SKELETON_WORDS_CLASSES[size],
      )}
    >
      <SkeletonLine
        width={width}
        size={size === "meta" || size === "label" ? "meta" : "title"}
        className={
          size === "display" || size === "displayLarge" ? "fr:h-5" : undefined
        }
      />
    </span>
  );
}

const SKELETON_WORDS_CLASSES = {
  displayLarge: "fr:text-display-large",
  display: "fr:text-display",
  heading: "fr:text-title",
  title: "fr:text-body",
  label: "fr:text-label",
  meta: "fr:text-meta",
} as const;

/** The head of one record that is loading (an event's, a task's): what it is, its name large, when, and a quiet line. */
export function SkeletonHead() {
  return (
    <div aria-hidden="true" className="fr:flex fr:flex-col fr:gap-1">
      <SkeletonWords size="label" width="short" />
      <SkeletonWords size="display" width="long" />
      <SkeletonWords width="medium" />
      <SkeletonWords size="label" width="short" />
    </div>
  );
}

/** A control that is loading: a switch, a picker, a search field. */
export function SkeletonControl({
  size = "base",
  className,
}: {
  size?: "large" | "base" | "small" | "chip" | "switch";
  /** Its width. */
  className: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "fr:block fr:shrink-0 fr:rounded-button fr:bg-fill-hover",
        SKELETON_CONTROL_CLASSES[size],
        className,
      )}
    />
  );
}

const SKELETON_CONTROL_CLASSES = {
  large: "fr:h-control-large",
  base: "fr:h-control",
  small: "fr:h-control-small",
  chip: "fr:h-chip",
  switch: "fr:h-icon",
} as const;

/**
 * A row that is loading: its lead's shape, its title and its meta line, at
 * the height of the `Row` it becomes.
 */
export function SkeletonRow({
  lead = "person",
  size = "base",
  meta = size === "base",
  width = "medium",
}: {
  /** `circle` is a task's row. */
  lead?: "person" | "thing" | "circle" | "none";
  size?: "base" | "compact";
  /** Whether that row has a line under its title. */
  meta?: boolean;
  width?: keyof typeof SKELETON_WIDTH_CLASSES;
}) {
  return (
    <div
      role="listitem"
      aria-hidden="true"
      className={cn(
        "fr:flex fr:items-center fr:gap-3.5 fr:border-t fr:border-line fr:px-control-inset fr:first:border-t-0",
        size === "base"
          ? "fr:min-h-row fr:py-2"
          : "fr:min-h-row-compact fr:py-1",
      )}
    >
      {lead === "none" ? null : lead === "person" ? (
        <SkeletonFace />
      ) : lead === "circle" ? (
        <span className="fr:block fr:size-icon fr:shrink-0 fr:rounded-full fr:border-2 fr:border-fill-active" />
      ) : (
        <span className="fr:block fr:size-face-medium fr:shrink-0 fr:rounded-tile fr:bg-fill-active" />
      )}
      <div className="fr:min-w-0 fr:flex-1">
        <SkeletonWords width={width} />
        {meta ? <SkeletonWords width="short" size="meta" /> : null}
      </div>
    </div>
  );
}

/** An event's ticket that is loading, the bigger next one, or a meeting's. */
export function SkeletonTicket({
  next = false,
  meeting = false,
}: {
  next?: boolean;
  meeting?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "fr:block fr:rounded-control fr:bg-fill-hover",
        next && "fr:h-ticket-next",
        meeting && "fr:h-ticket-day-tall",
        !next && !meeting && "fr:h-ticket",
      )}
    />
  );
}

/** Classes that are loading: as `ClassGrid` lays them out. */
export function SkeletonClassCards({ count = 3 }: { count?: number }) {
  return (
    <div aria-hidden="true" className="fr:grid fr:grid-cols-3 fr:gap-3">
      {Array.from({ length: count }, (_, card) => (
        <span
          key={card}
          className="fr:block fr:h-class-card fr:rounded-group fr:bg-fill-hover"
        />
      ))}
    </div>
  );
}

/** Tasks' cards that are loading, one under another. */
export function SkeletonTasks({ count = 2 }: { count?: number }) {
  return (
    <div aria-hidden="true" className="fr:flex fr:flex-col fr:gap-2.5">
      {Array.from({ length: count }, (_, card) => (
        <span
          key={card}
          className="fr:block fr:h-task-card fr:rounded-group fr:bg-fill-hover"
        />
      ))}
    </div>
  );
}

/** A section's title that is loading, in `SectionHeader`'s own height. */
export function SkeletonHeading() {
  return (
    <div
      aria-hidden="true"
      className="fr:flex fr:min-h-control-small fr:items-center"
    >
      <SkeletonLine width="short" />
    </div>
  );
}

/**
 * Wraps a loading shape and tells a screen reader once that it is loading,
 * so the bars themselves stay silent.
 */
export function Skeleton({
  label,
  className,
  children,
}: {
  /** What is loading: "Loading the directory". */
  label: string;
  className?: string;
  children: ReactNode;
}) {
  // A screen's content is not there while a skeleton shows (#7604).
  useHoldContent();
  return (
    <div
      role="status"
      aria-label={label}
      aria-busy="true"
      className={className}
    >
      {children}
    </div>
  );
}
