"use client";

import type { ReactNode } from "react";
import { cn } from "../ui/cn";
import { FLOAT_ENTER_CLASS, floatPanelClass } from "@repo/ui/web/float";
import { MenuHeading, MenuLine, menuRowClass } from "@repo/ui/web/menu-row";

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
      className={floatPanelClass(
        cn(
          FLOAT_ENTER_CLASS,
          "fr:z-float fr:absolute fr:inset-x-0",
          below ? "fr:top-full fr:mt-2" : "fr:bottom-full fr:mb-2",
        ),
        { holds: "rows" },
      )}
    >
      {title ? <MenuHeading id={titleId}>{title}</MenuHeading> : null}
      <ul
        id={id}
        role="listbox"
        aria-label={title ? undefined : label}
        aria-labelledby={title ? titleId : undefined}
        className="fr:m-0 fr:list-none fr:p-0"
      >
        {rows.map((row, index) => (
          <li key={rowId(row, index)} role="none">
            {divideBefore?.(row, index) ? <MenuLine /> : null}
            <div
              id={rowId(row, index)}
              role="option"
              aria-selected={index === current}
              data-highlighted={index === current ? "" : undefined}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onPick(row)}
              className={menuRowClass({}, "fr:font-medium")}
            >
              {children(row)}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
