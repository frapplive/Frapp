import type { ReactNode } from "react";
import { FOCUS_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import { UnreadDot } from "../unread/unread.web";
import type { MenuRowLook } from "./menu-row.look";
import {
  menuRowEnds,
  menuRowPicks,
  type MenuRowLead,
  type MenuRowSaid,
  type MenuRowSteps,
} from "./menu-row.model";

export type { MenuRowLead };

const uiClass = webLook<MenuRowLook>("menu-row");

const ROW_CLASS = "fr:select-none";

/**
 * What a row wears: a menu's, an option's in a list, a line under a field. The
 * list marks the one row it points at (`data-highlighted`, or cmdk's
 * `data-selected`); a row that is a button of its own `hovers`, and shows the
 * keyboard's focus. One ticked in a list that stays open is `picked`.
 */
export const menuRowClass = (
  said: Pick<MenuRowSaid, "danger" | "disabled"> & {
    hovers?: boolean;
    picked?: boolean;
  } = {},
  place = "",
) => {
  const { row, live } = menuRowPicks(said);
  const picks = {
    ...row,
    picked: said.picked ? "row" : undefined,
    ...live,
    hover: said.hovers && !said.disabled ? "row" : undefined,
  } as const;
  const cursor = said.disabled ? "fr:cursor-default" : "fr:cursor-pointer";
  const marked = said.hovers ? FOCUS_CLASS : "fr:outline-none";
  return uiClass("row", picks, `${ROW_CLASS} ${marked} ${cursor} ${place}`);
};

/** What is in a menu's row: its symbol, its words, and what is at its end. */
export function MenuRowBody({
  spoken,
  tint,
  ...said
}: MenuRowSaid &
  MenuRowSteps & {
    /** After its name, for a screen reader: that it is the one chosen. */
    spoken?: string;
    /** Its name's own color: a person's, in their role's. */
    tint?: string;
  }) {
  const { label, detail, hint, unread } = said;
  const picks = menuRowPicks(said);
  return (
    <>
      <span aria-hidden="true" className={uiClass("symbol", picks.symbol)}>
        {said.mark ?? <Symbol name={said.icon} size="regular" />}
      </span>
      <span className={uiClass("words")}>
        <span
          className={uiClass("label", picks.label, "fr:truncate")}
          style={tint && !said.disabled ? { color: tint } : undefined}
        >
          {label}
        </span>
        {detail ? (
          <span className={uiClass("detail", {}, "fr:truncate")}>{detail}</span>
        ) : null}
      </span>
      {spoken ? <span className="fr:sr-only">{spoken}</span> : null}
      {hint ? <span className={uiClass("hint")}>{hint}</span> : null}
      {unread ? <UnreadDot /> : null}
      {menuRowEnds(said).map((name) =>
        name === "check" ? (
          <Symbol key={name} name={name} size="small" />
        ) : (
          <span key={name} className={uiClass("end")}>
            <Symbol name={name} size="small" />
          </span>
        ),
      )}
    </>
  );
}

/** What the line between two groups of rows wears, and what it holds. */
export const menuLine = {
  className: uiClass("line"),
  children: <span className={uiClass("rule")} />,
};

/** The line between two groups of rows, in a list that isn't a menu. */
export const MenuLine = () => <div aria-hidden="true" {...menuLine} />;

/** A heading over a run of rows. A list it names gives it an `id`. */
export const MenuHeading = ({
  id,
  children,
}: {
  id?: string;
  children: ReactNode;
}) => (
  <p
    id={id}
    role={id ? undefined : "presentation"}
    className={uiClass("heading", {}, "fr:truncate")}
  >
    {children}
  </p>
);
