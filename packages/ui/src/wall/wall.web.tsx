import type { ReactNode } from "react";
import { webLook } from "../look/web";
import type { WallLook } from "./wall.look";
import {
  RING,
  wallDayPicks,
  type WallDayProps,
  type WallProps,
} from "./wall.model";

const uiClass = webLook<WallLook>("wall");

/**
 * With no room beside a long month's name, what turns it goes under every
 * month's, at the end: the arrows stay put while someone turns. A small wall
 * has the room, its month being in this type already.
 */
const NARROW_BAND_CLASS =
  "fr:@max-wall-narrow/wall:flex-wrap fr:@max-wall-narrow/wall:justify-end fr:@max-wall-narrow/wall:py-2";
const NARROW_MONTH_CLASS =
  "fr:@max-wall-narrow/wall:basis-full fr:@max-wall-narrow/wall:text-title fr:@max-wall-narrow/wall:font-bold";

/** A month on the wall. What a press on a day does is the caller's. */
export function Wall({
  month,
  aside,
  letters,
  foot,
  size,
  children,
}: WallProps) {
  return (
    <div className={uiClass("frame", {}, "fr:@container/wall")}>
      <span aria-hidden="true" className={uiClass("far")} />
      <span aria-hidden="true" className={uiClass("under")} />
      <div className={uiClass("card")}>
        <div
          className={uiClass(
            "band",
            { size },
            size ? undefined : NARROW_BAND_CLASS,
          )}
        >
          <h2
            className={uiClass(
              "month",
              { size },
              size ? undefined : NARROW_MONTH_CLASS,
            )}
          >
            {month}
          </h2>
          {aside}
        </div>
        <div className={uiClass("sheet")}>
          <div aria-hidden="true" className={uiClass("letters")}>
            {letters.map((letter, at) => (
              <span key={at} className={uiClass("letter")}>
                {letter}
              </span>
            ))}
          </div>
          {children}
          {foot}
        </div>
      </div>
    </div>
  );
}

/** Seven days, side by side. */
export function WallWeek({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <div className={uiClass("week", {}, className)}>{children}</div>;
}

/** One day: its number, the ring, and its dots. */
export function WallDay(props: WallDayProps) {
  const { number, dots, picked } = props;
  return (
    <span className={uiClass("day")}>
      <span className={uiClass("number")}>
        {picked ? (
          <span aria-hidden="true" className={uiClass("ring")}>
            <svg viewBox={RING.view} fill="none" preserveAspectRatio="none">
              <path
                d={RING.line}
                strokeWidth={RING.width}
                strokeLinecap="round"
                className={uiClass("ringLine")}
              />
            </svg>
          </span>
        ) : null}
        <span className={uiClass("digits", wallDayPicks(props))}>{number}</span>
      </span>
      <span aria-hidden="true" className={uiClass("dots")}>
        {dots.map((dot, at) => (
          <span key={at} className={uiClass("dot", { dot })} />
        ))}
      </span>
    </span>
  );
}
