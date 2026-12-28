import { Fragment } from "react";
import { webLook } from "../look/web";
import { SkeletonWords } from "../skeleton/skeleton.web";
import type { FiguresLook } from "./figures.look";
import { cellPicks, type FiguresProps, USUAL } from "./figures.model";

const uiClass = webLook<FiguresLook>("figures");

/** A few numbers side by side. What a press does is the caller's. */
export function Figures({ figures, around }: FiguresProps) {
  return (
    <div className={uiClass("frame")}>
      {figures.map((each, at) => (
        <Fragment key={each.key}>
          {around(
            each,
            <span className={uiClass("cell", cellPicks(at))}>
              <span className={uiClass("figure")}>{each.figure}</span>
              <span className={uiClass("label")}>{each.label}</span>
            </span>,
          )}
        </Fragment>
      ))}
    </div>
  );
}

/** The same numbers on their way. */
export function FigureBars() {
  return (
    <div aria-hidden="true" className={uiClass("frame")}>
      {USUAL.map((at) => (
        <span key={at} className="fr:min-w-0 fr:flex-1">
          <span className={uiClass("cell", cellPicks(at))}>
            <SkeletonWords size="heading" width="short" centered />
            <SkeletonWords size="label" width="medium" centered />
          </span>
        </span>
      ))}
    </div>
  );
}
