"use client";

import type { ReactNode } from "react";
import { cn } from "./cn";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { pressAttributes } from "./press-name";
import { S } from "./symbol";

/**
 * A table of things (Recruitment's List and a council's Recruitment): a real
 * `<table>`, so a screen reader reads each cell with its column's name and
 * hears which way a column is sorted, whose body is drawn as a group: rows
 * on one raised, edged surface, ruled apart, the open one held.
 */
export const TABLE_CLASS =
  "fr:w-full fr:border-separate fr:border-spacing-0 fr:text-label";

export const TABLE_BODY_CLASS = cn(
  "fr:[&>tr>td]:border-t fr:[&>tr>td]:border-line",
  "fr:[&>tr>td:first-child]:border-l fr:[&>tr>td:last-child]:border-r fr:[&>tr:last-child>td]:border-b",
  "fr:[&>tr:first-child>td:first-child]:rounded-tl-group fr:[&>tr:first-child>td:last-child]:rounded-tr-group",
  "fr:[&>tr:last-child>td:first-child]:rounded-bl-group fr:[&>tr:last-child>td:last-child]:rounded-br-group",
);

/** A row's own classes; `current` is the one open beside the list. */
export const tableRowClass = (current: boolean): string =>
  cn("fr:group", current ? "fr:[&>td]:bg-held" : "fr:[&>td]:bg-raised");

/**
 * One cell. Its body carries the row's hover, so the wash lies over the
 * raised surface rather than under it.
 */
export function TableCell({
  wide = false,
  muted = false,
  end = false,
  children,
}: {
  /** The name's column: takes the room the others leave, and truncates. */
  wide?: boolean;
  muted?: boolean;
  /** A number, or the last column, against the trailing edge. */
  end?: boolean;
  children: ReactNode;
}) {
  return (
    <td
      className={cn("fr:p-0 fr:align-middle", wide && "fr:w-full fr:max-w-0")}
    >
      <div
        className={cn(
          "fr:flex fr:min-h-row fr:items-center fr:px-3 fr:whitespace-nowrap fr:transition-colors fr:group-hover:bg-fill-hover",
          muted ? "fr:text-text-muted" : "fr:text-text",
          end && "fr:justify-end fr:tabular-nums",
        )}
      >
        {children}
      </div>
    </td>
  );
}

/** The name in the first column: the press that opens the row's thing. */
export function TableName({
  children,
  onOpen,
  track,
}: {
  children: string;
  onOpen: () => void;
  /** The name its presses are recorded under: a row's words never are. */
  track?: string;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      {...pressAttributes(track)}
      className={cn(
        "fr:flex fr:min-w-0 fr:cursor-pointer fr:rounded-tile fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:text-body fr:font-semibold fr:text-text fr:hover:underline",
        FOCUS_CLASS,
        REACH_CLASS,
      )}
    >
      {/* Cut here, so the button's own touch area isn't. */}
      <span className="fr:line-clamp-2 fr:min-w-0 fr:break-words fr:whitespace-normal">
        {children}
      </span>
    </button>
  );
}

/** An empty fact: a quiet dash, read out as `label`. */
export function TableNothing({ label }: { label: string }) {
  return (
    <>
      <span aria-hidden="true" className="fr:text-text-off">
        –
      </span>
      <span className="fr:sr-only">{label}</span>
    </>
  );
}

/** A column's header. With `onSort`, a press sorts by it. */
export function TableHeader({
  label,
  sort = null,
  onSort,
  end = false,
}: {
  label: string;
  sort?: "asc" | "desc" | null;
  onSort?: () => void;
  end?: boolean;
}) {
  const Arrow = sort === "asc" ? S.arrowUp : S.arrowDown;
  return (
    <th
      scope="col"
      aria-sort={
        !onSort
          ? undefined
          : sort === "asc"
            ? "ascending"
            : sort === "desc"
              ? "descending"
              : "none"
      }
      className={cn(
        "fr:px-3 fr:pb-2 fr:font-regular",
        end ? "fr:text-right" : "fr:text-left",
      )}
    >
      {onSort ? (
        <button
          type="button"
          onClick={onSort}
          {...pressAttributes(label)}
          className={cn(
            "fr:inline-flex fr:cursor-pointer fr:items-center fr:gap-1 fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:text-meta fr:whitespace-nowrap fr:text-text-muted fr:hover:text-text",
            sort && "fr:text-text",
            FOCUS_CLASS,
            REACH_CLASS,
          )}
        >
          {label}
          {sort ? (
            <Arrow aria-hidden="true" className="fr:size-icon-small" />
          ) : null}
        </button>
      ) : (
        <span className="fr:text-meta fr:whitespace-nowrap fr:text-text-muted">
          {label}
        </span>
      )}
    </th>
  );
}
