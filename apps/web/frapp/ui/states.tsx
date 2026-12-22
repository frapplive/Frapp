"use client";

import { useHoldContent } from "./content-ready";
import type { ReactNode } from "react";
import { canTryAgain, errorCopy } from "@repo/hooks/error-copy";
import { ERROR_CARD_WORDS } from "@repo/validation";
import { Button } from "./button";
import { cn } from "./cn";
import { S } from "./symbol";

/**
 * The empty line: one muted line where the rows would be, and at most one
 * quiet action after it. A search that matched nothing, a quiet week, a list
 * with nothing in it yet. Never a card, never a picture, never a paragraph.
 * Inside a Group it reads as the group's only row. Changed in #8480 by stitch,
 * 2026-12-20 (Paul's ask of 2026-12-20): the one exception is an empty day in
 * Month's side pane (`DayPane`), which draws `DayArt` above the line.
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
  const line = body ?? (error === undefined ? null : errorCopy(error));
  const retry = onRetry && (error === undefined || canTryAgain(error));
  return (
    <div
      role="alert"
      className={cn(
        "fr:flex fr:items-center fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-3",
        className,
      )}
    >
      <S.problem
        aria-hidden="true"
        className="fr:size-icon fr:shrink-0 fr:text-bad"
      />
      <div className="fr:min-w-0 fr:flex-1">
        <div className="fr:text-body fr:font-medium fr:text-text">{title}</div>
        {line ? (
          <div className="fr:text-meta fr:text-text-muted">{line}</div>
        ) : null}
      </div>
      {retry ? (
        <Button
          track="states: retry label"
          size="small"
          pending={retrying}
          onClick={onRetry}
        >
          {retryLabel}
        </Button>
      ) : null}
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

/** A face that is loading. */
export function SkeletonFace() {
  return (
    <span
      aria-hidden="true"
      className="fr:block fr:size-face-medium fr:shrink-0 fr:rounded-full fr:bg-fill-active"
    />
  );
}

/** A row that is loading: its lead's shape, its title and its meta line. */
export function SkeletonRow({
  lead = "person",
  size = "base",
  width = "medium",
}: {
  lead?: "person" | "thing" | "none";
  size?: "base" | "compact";
  width?: keyof typeof SKELETON_WIDTH_CLASSES;
}) {
  return (
    <div
      role="listitem"
      aria-hidden="true"
      className={cn(
        "fr:flex fr:items-center fr:gap-3.5 fr:border-t fr:border-line fr:px-control-inset fr:first:border-t-0",
        size === "base" ? "fr:h-row" : "fr:h-row-compact",
      )}
    >
      {lead === "none" ? null : lead === "person" ? (
        <SkeletonFace />
      ) : (
        <span className="fr:block fr:size-face-medium fr:shrink-0 fr:rounded-tile fr:bg-fill-active" />
      )}
      <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-2">
        <SkeletonLine width={width} />
        {size === "base" ? <SkeletonLine width="short" size="meta" /> : null}
      </div>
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
