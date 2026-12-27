import { Children, Fragment } from "react";
import { asDrawn } from "../look/slot";
import { webLook } from "../look/web";
import type { PlateLook } from "./plate.look";
import {
  plateCut,
  rowPicks,
  type PlateAddressProps,
  type PlateProps,
  type PlateRowProps,
  type SmallPlateProps,
} from "./plate.model";

const uiClass = webLook<PlateLook>("plate");
const WORDS_CLASS = "fr:max-w-full fr:break-words";

/** Something officers set up, in its own color, and what is set about it. */
export function Plate({
  color,
  over,
  name,
  writing,
  lead,
  end,
  children,
}: PlateProps<string>) {
  const { stub, light, picks } = plateCut(color, writing);
  const nameClass = uiClass("name", picks, WORDS_CLASS);
  const rows = Children.toArray(children);
  return (
    <div className={uiClass("frame")}>
      {/* The colors are the chapter's own, so no token names them. */}
      <div className={uiClass("end")} style={{ backgroundColor: stub }}>
        {lead}
        <div className={uiClass("named", {}, "fr:min-w-0")}>
          {over ? <p className={uiClass("over", picks)}>{over}</p> : null}
          <div className={uiClass("nameBox", picks)}>
            {typeof name === "string" ? (
              <p className={nameClass}>{name}</p>
            ) : (
              name(nameClass)
            )}
          </div>
        </div>
        {end}
      </div>
      <div className={uiClass("rest")} style={{ backgroundImage: light }}>
        {rows.map((row, at) => (
          <Fragment key={at}>
            {at > 0 ? <div className={uiClass("rule")} /> : null}
            {row}
          </Fragment>
        ))}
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
  const valueClass = uiClass("value", {}, "fr:min-w-0 fr:break-words");
  const picks = rowPicks(value);
  return around(
    <span className={uiClass("row")}>
      <span
        className={uiClass("says", picks, value ? "fr:shrink-0" : "fr:min-w-0")}
      >
        <span className={uiClass("label")}>{label}</span>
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

/** An address on it, cut short where it is long: what copies it copies it all. */
export function PlateAddress({ address, line, end }: PlateAddressProps) {
  return (
    <div className={uiClass("held")}>
      <div className={uiClass("tile")}>
        <span
          className={uiClass("address", {}, "fr:min-w-0 fr:flex-1 fr:truncate")}
        >
          {address}
        </span>
        {end}
      </div>
      {line ? <p className={uiClass("until")}>{line}</p> : null}
    </div>
  );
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
