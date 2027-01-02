"use client";

import type { ComponentPropsWithRef } from "react";
import { FOCUS_INSIDE_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { FindCardLook } from "./find-card.look";
import {
  type FindAddProps,
  type FindCardProps,
  type FindLineProps,
  type FindRowProps,
  type FindWordsProps,
  ruledLine,
} from "./find-card.model";

const uiClass = webLook<FindCardLook>("find-card");
const ROW_CLASS = `fr:w-full fr:cursor-pointer fr:text-left ${FOCUS_INSIDE_CLASS}`;
const TWO_LINES_CLASS = "fr:line-clamp-2 fr:break-words";

/**
 * A card over the house, or over the words beside it. What is in it scrolls
 * when there is more than there is room for; `foot` stays.
 */
export function FindCard({
  children,
  foot,
  lifted = false,
}: FindCardProps & {
  /** Off over a phone's field: its shadow would fall on what is typed. */
  lifted?: boolean;
}) {
  return (
    <div
      className={uiClass(
        "card",
        { over: lifted ? "house" : undefined },
        "fr:min-h-0",
      )}
    >
      <div className="fr:min-h-0 fr:overflow-y-auto fr:overscroll-contain">
        {children}
      </div>
      {foot}
    </div>
  );
}

type Pressed = {
  id?: string;
  /** The one Enter takes, while a field drives the card. */
  lit?: boolean;
  onClick: () => void;
};

/** One that opens a menu has no press of its own: `Menu` hands it the rest. */
type Opening = Omit<ComponentPropsWithRef<"button">, "onClick"> & {
  onClick?: () => void;
};

/** A line of a card, and what it opens. */
export function FindRow({
  id,
  track,
  label,
  lit = false,
  ruled,
  onClick,
  children,
  ...trigger
}: FindRowProps & Omit<Pressed, "onClick"> & Opening) {
  return (
    <button
      {...pressAttributes(track)}
      id={id}
      type="button"
      aria-label={label}
      // A press leaves the cursor where it is, and a phone's keyboard up.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      {...trigger}
      className={uiClass(
        "row",
        {
          is: lit ? "lit" : undefined,
          line: ruledLine(ruled),
          hover: "row",
          press: "row",
        },
        ROW_CLASS,
      )}
    >
      {children}
    </button>
  );
}

/** Adding what was typed, under what was found. */
export const FindAdd = (row: FindAddProps & Pressed) => (
  <FindRow {...row}>
    <span className={uiClass("symbol")}>
      <Symbol name="plus" size="regular" />
    </span>
    <span className={uiClass("add", {}, "fr:truncate")}>{row.label}</span>
  </FindRow>
);

/** A line that is no press itself, with a button at its end. */
export const FindLine = ({ ruled, children }: FindLineProps) => (
  <div className={uiClass("row", { line: ruledLine(ruled), end: "button" })}>
    {children}
  </div>
);

export const FindWords = ({ title, detail, status }: FindWordsProps) => (
  <span className={uiClass("words")}>
    <span
      className={uiClass("title", {}, `${TWO_LINES_CLASS} fr:wrap-anywhere`)}
    >
      {title}
    </span>
    {detail ? (
      <span className={uiClass("detail", {}, TWO_LINES_CLASS)}>{detail}</span>
    ) : null}
    {status ? <span className={uiClass("status")}>{status}</span> : null}
  </span>
);

/** The mark at the end of a row that opens something. */
export const Opens = () => (
  <span className={uiClass("symbol")}>
    <Symbol name="open" size="regular" />
  </span>
);

/** What a press does, at the end of a row that sets something up. */
export const FindPill = ({ label }: { label: string }) => (
  <span className={uiClass("pill")}>
    <span className={uiClass("pillWords")}>{label}</span>
  </span>
);
