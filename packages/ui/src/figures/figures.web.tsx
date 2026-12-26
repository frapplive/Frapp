import { Fragment } from "react";
import { webLook } from "../look/web";
import type { FiguresLook } from "./figures.look";
import type { FiguresProps } from "./figures.model";

const uiClass = webLook<FiguresLook>("figures");

/** A few numbers side by side. What a press does is the caller's. */
export function Figures({ figures, around }: FiguresProps) {
  return (
    <div className={uiClass("frame")}>
      {figures.map((each, at) => (
        <Fragment key={each.key}>
          {around(
            each,
            <span
              className={uiClass("cell", {
                place: at > 0 ? "next" : undefined,
              })}
            >
              <span className={uiClass("figure")}>{each.figure}</span>
              <span className={uiClass("label")}>{each.label}</span>
            </span>,
          )}
        </Fragment>
      ))}
    </div>
  );
}
