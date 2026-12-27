import { asDrawn } from "../look/slot";
import { webLook } from "../look/web";
import type { HistoryLook } from "./history.look";
import { placeOf, type HistoryProps } from "./history.model";

const uiClass = webLook<HistoryLook>("history");

/** What has happened, newest first. */
export function History({ items }: HistoryProps) {
  return (
    <ul className={uiClass("frame")}>
      {items.map(({ id, symbol, title, line, end, around = asDrawn }, at) => (
        <li key={id}>
          {around(
            <span className={uiClass("item")}>
              <span className={uiClass("side")}>
                <span className={uiClass("symbol")}>{symbol}</span>
                {at < items.length - 1 ? (
                  <span aria-hidden="true" className={uiClass("thread")} />
                ) : null}
              </span>
              <span className={uiClass("words", { at: placeOf(at, items) })}>
                <span className={uiClass("title")}>{title}</span>
                {line ? <span className={uiClass("line")}>{line}</span> : null}
              </span>
              {end ? <span className={uiClass("end")}>{end}</span> : null}
            </span>,
          )}
        </li>
      ))}
    </ul>
  );
}
