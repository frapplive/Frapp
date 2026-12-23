import { RUSH_RATING_MAX } from "@repo/validation";
import { cn } from "./cn";
import { S } from "./symbol";

/**
 * A rating to read, never to press: its whole stars lit, then the average in
 * figures and how many ratings it is from. The stars are a drawing; the
 * figures say it.
 */
export function Stars({
  lit,
  average,
  count,
  className,
}: {
  /** How many are lit: `rushRatingStars` of the average, so it follows the figure. */
  lit: number;
  /** "4.5". */
  average: string;
  /** "14 ratings". */
  count?: string;
  className?: string;
}) {
  return (
    <span
      data-part="stars"
      className={cn(
        "fr:inline-flex fr:items-center fr:gap-2 fr:whitespace-nowrap",
        className,
      )}
    >
      <span aria-hidden="true" className="fr:flex fr:gap-0.5">
        {Array.from({ length: RUSH_RATING_MAX }, (_, at) => {
          const on = at < lit;
          return (
            <S.star
              key={at}
              data-lit={on || undefined}
              fill="currentColor"
              strokeWidth={0}
              className={cn(
                "fr:size-icon-small",
                on ? "fr:text-text" : "fr:text-text-off",
              )}
            />
          );
        })}
      </span>
      <span className="fr:font-semibold fr:text-text">{average}</span>
      {count ? <span className="fr:text-text-muted">{count}</span> : null}
    </span>
  );
}

/** A rating in a list: one star and its average, in the line's own size. */
export function StarFigure({
  average,
  label,
}: {
  /** "4.5". */
  average: string;
  /** The rating in words, for a screen reader. */
  label: string;
}) {
  return (
    <span
      role="img"
      aria-label={label}
      className="fr:flex fr:shrink-0 fr:items-center fr:gap-0.5 fr:tabular-nums"
    >
      <S.star
        aria-hidden="true"
        fill="currentColor"
        strokeWidth={0}
        className="fr:size-icon-small"
      />
      {average}
    </span>
  );
}
