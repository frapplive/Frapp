import { TickBox } from "../box/box.web";
import { webLook } from "../look/web";
import type { PadLook } from "./pad.look";
import {
  STITCH_WIDTH,
  STITCHES,
  type PadHeadingProps,
  type PadLineProps,
  type PadProps,
} from "./pad.model";

const uiClass = webLook<PadLook>("pad");

/** A pad of yellow paper, with `PadHeading`s and `PadLine`s on its page. */
export function Pad({ children }: PadProps) {
  return (
    <div className={uiClass("frame")}>
      <span aria-hidden="true" className={uiClass("far")} />
      <span aria-hidden="true" className={uiClass("under")} />
      <div className={uiClass("card")}>
        <span aria-hidden="true" className={uiClass("band")}>
          <span className={uiClass("seam")}>
            <svg className={uiClass("stitch")}>
              <line
                x2="100%"
                y1="60%"
                y2="60%"
                strokeWidth={STITCH_WIDTH}
                strokeDasharray={STITCHES}
                className={uiClass("thread")}
              />
            </svg>
          </span>
        </span>
        <div className={uiClass("page")}>
          <span aria-hidden="true" className={uiClass("margin")} />
          {children}
        </div>
      </div>
    </div>
  );
}

export function PadHeading({ children, count, late }: PadHeadingProps) {
  return (
    <div className={uiClass("heading", {}, "fr:block")}>
      <h2
        className={uiClass(
          "headingWord",
          { line: late ? "late" : undefined },
          "fr:inline",
        )}
      >
        {children}
      </h2>
      {count ? (
        <span className={uiClass("headingCount", {}, "fr:ml-2 fr:inline")}>
          {count}
        </span>
      ) : null}
    </div>
  );
}

/** One thing on the pad. What a press does, and a tick, is the caller's. */
export function PadLine({ title, when, late, box, current }: PadLineProps) {
  const at = current ? "current" : undefined;
  return (
    <span className={uiClass("row", { at })}>
      <span className={uiClass("box")}>
        <TickBox state={box} />
      </span>
      <span className={uiClass("words")}>
        <span
          className={uiClass(
            "title",
            { state: box === "done" ? "done" : undefined },
            "fr:line-clamp-2",
          )}
        >
          {title}
        </span>
        {when ? (
          <span
            className={uiClass(
              "when",
              { line: late ? "late" : undefined, at },
              "fr:line-clamp-2",
            )}
          >
            {when}
          </span>
        ) : null}
      </span>
    </span>
  );
}

/** What shows the rest of a heading's lines. */
export function PadMore({ children }: { children: string }) {
  return <span className={uiClass("more")}>{children}</span>;
}
