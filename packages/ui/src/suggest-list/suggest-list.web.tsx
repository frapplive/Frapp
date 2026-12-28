"use client";

import { Face } from "../face/face.web";
import { FLOAT_ENTER_CLASS, floatPanelClass } from "../float/float.web";
import { webLook } from "../look/web";
import {
  MenuHeading,
  MenuLine,
  menuRowClass,
  OptionBody,
} from "../menu-row/menu-row.web";
import { Symbol } from "../symbol/symbol.web";
import type { SuggestListLook } from "./suggest-list.look";
import type { SuggestListProps, SuggestRow } from "./suggest-list.model";

export type { SuggestRow };

const uiClass = webLook<SuggestListLook>("suggest-list");
const OVER_CLASS = "fr:bottom-full fr:mb-2";
const UNDER_CLASS = "fr:top-full fr:mt-2";
const LIST_CLASS = "fr:m-0 fr:list-none fr:p-0";

/** A row's id, for the field to say which one its keys are on. */
export const suggestRowId = (listId: string, key: string) => `${listId}-${key}`;

/** Where an arrow takes the lit row, round from an end; `null`, no arrow. */
export function suggestStep(key: string, at: number, count: number) {
  const by = { ArrowDown: 1, ArrowUp: -1 }[key];
  return by === undefined ? null : (at + by + count) % count;
}

/**
 * What is offered as someone types, over the field at its width: who an `@`
 * reaches, what a `+` links, the commands a `/` runs. The cursor never leaves
 * the field, which owns the keys and points at the row that is `lit`; a press
 * picks without taking the focus.
 */
export function SuggestList({
  id,
  label,
  title,
  rows,
  lit,
  below = false,
  onPick,
}: SuggestListProps & {
  id: string;
  /** Which row the field's keys are on. */
  lit: number;
  /** A heading over the rows, which names it. */
  title?: string;
  /** Under the field: one at the top of a dialog, which would clip it. */
  below?: boolean;
}) {
  const titleId = `${id}-title`;
  return (
    <div
      className={floatPanelClass(
        `${FLOAT_ENTER_CLASS} fr:z-float fr:absolute fr:inset-x-0 ${below ? UNDER_CLASS : OVER_CLASS}`,
        { holds: "rows" },
      )}
    >
      {title ? <MenuHeading id={titleId}>{title}</MenuHeading> : null}
      <ul
        id={id}
        role="listbox"
        aria-label={title ? undefined : label}
        aria-labelledby={title ? titleId : undefined}
        className={uiClass("list", {}, LIST_CLASS)}
      >
        {rows.map(({ key, ruled, lead, ...said }, index) => (
          <li key={key} role="none">
            {ruled ? <MenuLine /> : null}
            <div
              id={suggestRowId(id, key)}
              role="option"
              aria-selected={index === lit}
              data-highlighted={index === lit ? "" : undefined}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onPick(index)}
              className={menuRowClass(said)}
            >
              <OptionBody
                {...said}
                lead={<Lead of={lead} name={said.label} />}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Lead({ of, name }: { of: SuggestRow["lead"]; name: string }) {
  if (!of) return null;
  if ("face" in of) return <Face {...of.face} name={name} size="small" />;
  return (
    <span
      aria-hidden="true"
      className={uiClass("glyph")}
      style={of.tint ? { color: of.tint } : undefined}
    >
      <Symbol name={of.symbol} size="small" />
    </span>
  );
}
