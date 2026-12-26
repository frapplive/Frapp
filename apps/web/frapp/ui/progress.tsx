import type { ComponentPropsWithRef } from "react";
import { cn } from "./cn";

/**
 * How far along something is, as a ring: a faint track and the share done
 * drawn round it from the top, clockwise (a photo going up, the setup row).
 * Drawing only, unless it is given a role: what it sits in says the progress
 * in words. The phone's `ui/progress.tsx` draws the same.
 */
export function ProgressRing({
  share,
  size,
  line,
  trackClass,
  fillClass,
  ...props
}: Omit<ComponentPropsWithRef<"svg">, "children"> & {
  /** From 0 to 1; at 0 only the track is drawn. */
  share: number;
  size: number;
  line: number;
  trackClass: string;
  fillClass: string;
}) {
  const middle = size / 2;
  const r = (size - line) / 2;
  const around = 2 * Math.PI * r;
  const ring = { cx: middle, cy: middle, r, strokeWidth: line, fill: "none" };
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden={props.role ? undefined : true}
      {...props}
    >
      <circle {...ring} className={trackClass} />
      {share > 0 ? (
        <circle
          {...ring}
          strokeLinecap="round"
          strokeDasharray={`${around} ${around}`}
          strokeDashoffset={around * (1 - Math.min(1, share))}
          transform={`rotate(-90 ${middle} ${middle})`}
          className={cn(
            "fr:transition-all fr:duration-micro fr:motion-reduce:transition-none",
            fillClass,
          )}
        />
      ) : null}
    </svg>
  );
}

/** How many of a few things are done, as one bar in parts: a part for each. */
export function ProgressParts({
  done,
  total,
}: {
  done: number;
  total: number;
}) {
  return (
    <div
      aria-hidden="true"
      data-part="progress-parts"
      className="fr:flex fr:gap-1"
    >
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          data-done={index < done || undefined}
          className={cn(
            "fr:h-step-dash-height fr:flex-1 fr:rounded-full",
            index < done ? "fr:bg-ok" : "fr:bg-line-strong",
          )}
        />
      ))}
    </div>
  );
}

/** A share from 0 to 1 as a width, or a place, along the bar. */
const along = (share: number) => `${Math.min(1, Math.max(0, share)) * 100}%`;

/** `thin` in a row; `thick` where a page is about it. */
const BAR_SIZE_CLASSES = { thin: "fr:h-1", thick: "fr:h-2" } as const;

/**
 * How far along something is, as one bar. Drawing only: the figure
 * beside it, or the row it sits in, says it in words.
 *
 * `then` is a second share after the first, in its own colour, with a thin
 * gap between the two (a time's yes, then its if needed).
 *
 * `mark` is a point it has to reach (a vote's quorum): a tick across the bar
 * with its words over it. The words stop short of the bar's ends, so a mark
 * near either is still read whole.
 */
export function ProgressBar({
  share,
  size = "thin",
  fillClass = "fr:bg-text",
  then,
  mark,
  className,
}: {
  /** From 0 to 1. */
  share: number;
  size?: keyof typeof BAR_SIZE_CLASSES;
  fillClass?: string;
  then?: { share: number; fillClass: string };
  mark?: { share: number; label: string };
  className?: string;
}) {
  const bar = (
    <span
      aria-hidden="true"
      data-part="progress-bar"
      className={cn(
        "fr:flex fr:overflow-hidden fr:rounded-bar fr:bg-fill-active",
        BAR_SIZE_CLASSES[size],
        mark ? undefined : className,
      )}
    >
      <span
        className={cn("fr:h-full fr:rounded-bar", fillClass)}
        style={{ width: along(share) }}
      />
      {then && then.share > 0 ? (
        <span
          className={cn(
            "fr:h-full fr:rounded-bar",
            share > 0 && "fr:ml-px",
            then.fillClass,
          )}
          style={{ width: along(then.share) }}
        />
      ) : null}
    </span>
  );
  if (!mark) return bar;
  return (
    <span aria-hidden="true" className={cn("fr:block", className)}>
      <span
        className="fr:relative fr:block fr:w-fit fr:-translate-x-1/2 fr:text-meta fr:whitespace-nowrap fr:text-text-muted"
        style={{
          left: `clamp(2.25rem, ${along(mark.share)}, calc(100% - 2.25rem))`,
        }}
      >
        {mark.label}
      </span>
      {/* The tick stands past the bar at both edges. */}
      <span className="fr:relative fr:block fr:py-1.5">
        {bar}
        <span
          data-part="progress-mark"
          className="fr:absolute fr:inset-y-0 fr:w-0.5 fr:-translate-x-1/2 fr:rounded-full fr:bg-text"
          style={{ left: along(mark.share) }}
        />
      </span>
    </span>
  );
}
