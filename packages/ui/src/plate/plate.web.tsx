"use client";

import { Children, Fragment, type ReactNode } from "react";
import { asDrawn } from "../look/slot";
import { webLook } from "../look/web";
import {
  OnPlateProvider,
  PLATE_FOCUS_CLASSES,
} from "../stands-on/stands-on.web";
import type { PlateLook } from "./plate.look";
import {
  plateCut,
  rowPicks,
  type PlateTileProps,
  type PlateProps,
  type PlateRowProps,
  type SmallPlateProps,
} from "./plate.model";

const uiClass = webLook<PlateLook>("plate");
const WORDS_CLASS = "fr:max-w-full fr:break-words";

/** What a press around a whole row or tile of it wears. */
export const PLATE_PRESS_CLASS = `fr:block fr:w-full fr:cursor-pointer fr:rounded-tile fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:disabled:cursor-default ${PLATE_FOCUS_CLASSES.rest}`;

/**
 * Something officers set up, in its own color, and what is set about it. The
 * controls on it are told what they stand on: its colored end, or the rest.
 */
export function Plate({
  color,
  over,
  name,
  writing,
  lead,
  end,
  children,
}: PlateProps<string>) {
  const { stub, side, light, picks } = plateCut(color, writing);
  const nameClass = uiClass("name", picks, WORDS_CLASS);
  const onEnd = (it: ReactNode) =>
    it && <OnPlateProvider value={side}>{it}</OnPlateProvider>;
  const rows = Children.toArray(children);
  return (
    <div className={uiClass("frame")}>
      {/* The colors are the chapter's own, so no token names them. */}
      <div className={uiClass("end")} style={{ backgroundColor: stub }}>
        {onEnd(lead)}
        <div className={uiClass("named", {}, "fr:min-w-0")}>
          {over ? <p className={uiClass("over", picks)}>{over}</p> : null}
          <div className={uiClass("nameBox", picks)}>
            {typeof name === "string" ? (
              <h2 className={nameClass}>{name}</h2>
            ) : (
              onEnd(name(nameClass))
            )}
          </div>
        </div>
        {onEnd(end)}
      </div>
      <div className={uiClass("rest")} style={{ backgroundImage: light }}>
        <OnPlateProvider value="rest">
          {rows.map((row, at) => (
            <Fragment key={at}>
              {at > 0 ? <div className={uiClass("rule")} /> : null}
              {row}
            </Fragment>
          ))}
        </OnPlateProvider>
      </div>
    </div>
  );
}

/** One thing set about it. */
export function PlateRow({
  label,
  note,
  value,
  children,
  around = asDrawn,
}: PlateRowProps<string>) {
  // Long words wrap beside the label, where a part's never shrink.
  const valueClass = uiClass(
    "value",
    {},
    "fr:min-w-0 fr:shrink fr:break-words",
  );
  const picks = rowPicks(value);
  return around(
    <span className={uiClass("row")}>
      <span
        className={uiClass("says", picks, value ? "fr:shrink-0" : "fr:min-w-0")}
      >
        <span className={uiClass("label", {}, "fr:whitespace-pre-line")}>
          {label}
        </span>
        {note ? <span className={uiClass("note")}>{note}</span> : null}
      </span>
      <span className={uiClass("side", picks, "fr:min-w-0")}>
        {typeof value === "string" ? (
          <span className={valueClass}>{value}</span>
        ) : (
          value?.(valueClass)
        )}
        {children}
      </span>
    </span>,
  );
}

/** Something set into it, cut short where it is long: what copies it copies it all. */
export function PlateTile({
  words,
  lead,
  line,
  end,
  around = asDrawn,
}: PlateTileProps) {
  return (
    <div className={uiClass("held")}>
      {around(
        <span className={uiClass("tile")}>
          {lead}
          <span
            className={uiClass(
              "tileWords",
              {},
              "fr:min-w-0 fr:flex-1 fr:truncate",
            )}
          >
            {words}
          </span>
          {end}
        </span>,
      )}
      {line ? <p className={uiClass("until")}>{line}</p> : null}
    </div>
  );
}

/** Picks that say what they are themselves: a day, how long. They wrap. */
export function PlatePicks({ children }: { children: ReactNode }) {
  return <div className={uiClass("picks")}>{children}</div>;
}

/** The plate as one line of a list. What a press does is the caller's. */
export function SmallPlate({ color, lead, name, line, end }: SmallPlateProps) {
  const { stub, light } = plateCut(color);
  return (
    <span className={uiClass("small")}>
      <span className={uiClass("smallEnd")} style={{ backgroundColor: stub }}>
        {lead}
      </span>
      <span className={uiClass("smallRest")} style={{ backgroundImage: light }}>
        <span className={uiClass("smallWords", {}, "fr:min-w-0")}>
          <span className={uiClass("smallName", {}, WORDS_CLASS)}>{name}</span>
          {line ? (
            <span className={uiClass("smallLine", {}, WORDS_CLASS)}>
              {line}
            </span>
          ) : null}
        </span>
        {end}
      </span>
    </span>
  );
}
