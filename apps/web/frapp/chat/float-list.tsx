"use client";

import type { ReactNode } from "react";
import { cn } from "../ui/cn";
import { MENU_ITEM_CLASS, MENU_SEPARATOR_CLASS } from "../ui/menu";
import { FLOAT_ENTER_CLASS, FLOAT_SURFACE_CLASS } from "../ui/popover";

/**
 * The one list the composer floats over its field: the `@` and `+` list
 * (`mention-list.tsx`), the `/` list and a command's choices
 * (`slash-list.tsx`). The rows are the menu's, so it reads as the plus's
 * twin. The cursor never leaves the field, which owns the keys and points at
 * the current row; a press picks without taking the focus.
 */
export function FloatList<Row>({
  id,
  label,
  title,
  rows,
  current,
  rowId,
  onPick,
  children,
  divideBefore,
  below = false,
}: {
  id: string;
  /** The list's name for a screen reader, when it shows no heading. */
  label?: string;
  /** A heading over the rows, which names the list. */
  title?: string;
  rows: readonly Row[];
  current: number;
  rowId: (row: Row, index: number) => string;
  onPick: (row: Row) => void;
  /** What is inside a row. */
  children: (row: Row) => ReactNode;
  /** A line before this row. */
  divideBefore?: (row: Row, index: number) => boolean;
  /** Under the field rather than over it (a field at a dialog's top). */
  below?: boolean;
}) {
  const titleId = `${id}-title`;
  return (
    <div
      className={cn(
        FLOAT_SURFACE_CLASS,
        FLOAT_ENTER_CLASS,
        "fr:z-float fr:absolute fr:inset-x-0 fr:p-1.5",
        below ? "fr:top-full fr:mt-2" : "fr:bottom-full fr:mb-2",
      )}
    >
      {title ? (
        <p
          id={titleId}
          className="fr:m-0 fr:truncate fr:px-2.5 fr:pt-1 fr:pb-1.5 fr:text-meta fr:font-semibold fr:text-text-muted"
        >
          {title}
        </p>
      ) : null}
      <ul
        id={id}
        role="listbox"
        aria-label={title ? undefined : label}
        aria-labelledby={title ? titleId : undefined}
        className="fr:m-0 fr:list-none fr:p-0"
      >
        {rows.map((row, index) => (
          <li key={rowId(row, index)} role="none">
            {divideBefore?.(row, index) ? (
              <div aria-hidden="true" className={MENU_SEPARATOR_CLASS} />
            ) : null}
            <div
              id={rowId(row, index)}
              role="option"
              aria-selected={index === current}
              data-highlighted={index === current ? "" : undefined}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onPick(row)}
              className={cn(MENU_ITEM_CLASS, "fr:text-text")}
            >
              {children(row)}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
