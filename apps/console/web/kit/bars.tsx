import { useState } from "react";

import { Chip } from "./chip.js";
import { BAR_ROW, BARS_EDGE, barsHeight, BARS_SHOWN } from "./chart-size.js";
import { fit, TIP_LINE, tipWidth } from "./svg-text.js";
import { useWidth } from "./use-width.js";

/** One bar: its name, its number in milliseconds, how that number is said, and what pointing at it adds. */
export interface Bar {
  key: string;
  label: string;
  ms: number;
  said: string;
  /** Drawn in the bad colour. */
  bad: boolean;
  tip: string;
  /** A slower figure (the slowest 5% or tenth, as `legend` names it), drawn as a paler bar behind the median one, when known. */
  slowMs?: number | null;
  /** Where pressing the row leads, said to a screen reader as a link. */
  onPress?: () => void;
  /** The bar split into parts that add up to `ms`, drawn one after another in `partsLegend`'s colours (#7512). */
  parts?: readonly number[];
}

const BAR_HEIGHT = 16;
const EDGE = { top: BARS_EDGE.top, bottom: BARS_EDGE.bottom, right: 64 };
/** Room at the right for two numbers ("3.8 s · 7.4 s") when the bars carry their slowest 5% or are split. */
const TWO_RIGHT = 104;
/** The names on the left, 12px mono: about this many pixels a letter, and at most this share of the width. */
const NAME_EM = 7.2;
const NAME_SHARE = 0.4;
const NAME_MOST = 240;

/** A split bar's parts, end to end from the left, each in its own colour (`p0`, `p1`, …); a part too thin to see is still drawn a pixel wide. */
function Parts({ parts, x, y }: { parts: readonly number[]; x: (ms: number) => number; y: number }) {
  // Each part starts where the ones before it end.
  const ends = parts.map((_, index) => parts.slice(0, index + 1).reduce((sum, part) => sum + part, 0));
  return (
    <>
      {parts.map((part, index) => {
        const start = x((ends[index] as number) - part);
        return part > 0 ? <rect key={index} className={`br p${index}`} x={start} y={y} width={Math.max(1, x(ends[index] as number) - start)} height={BAR_HEIGHT} /> : null;
      })}
    </>
  );
}

/**
 * Horizontal bars, one per row, drawn as SVG at its box's real width (never a
 * scaled viewBox), with every length an attribute (the content security
 * policy allows no style written into a page). A dashed line marks the goal;
 * a bar past `bad` is drawn in the bad colour. Pointing at a row, or tabbing
 * to it, shows its name, its number and its `tip` in a tooltip. A bar with
 * `slowMs` has its slower figure drawn as a paler bar behind it, so both are
 * seen without pointing; `legend` names the two. A bar with `onPress` is a
 * link: a click, Enter or Space on its row presses it. With no goal no line
 * is drawn. A bar with `parts` is drawn as its parts end to end, keyed by
 * `partsLegend`. With no bars it is not drawn.
 */
export function Bars({
  title,
  bars: all,
  goal = null,
  goalLabel = "",
  legend,
  partsLegend,
}: {
  title: string;
  bars: readonly Bar[];
  goal?: number | null;
  goalLabel?: string;
  legend?: readonly [string, string] | null;
  /** The parts' names, in order, when the bars are split (`Bar.parts`): a key of colours above the bars. */
  partsLegend?: readonly string[] | null;
}) {
  const [at, setAt] = useState<number | null>(null);
  const [box, width] = useWidth<SVGSVGElement>();
  const bars = all.slice(0, BARS_SHOWN);
  if (bars.length === 0) return null;

  const longest = Math.max(...bars.map((one) => one.label.length));
  const nameRoom = Math.min(NAME_MOST, Math.max(80, Math.floor(width * NAME_SHARE)), Math.ceil(longest * NAME_EM) + 12);
  const left = nameRoom;
  // Two numbers at a bar's end ("3.8 s · 7.4 s", or a split bar's "230 ms · 6.0 DB") need the wider room.
  const two = bars.some((one) => typeof one.slowMs === "number" || one.parts !== undefined);
  const room = Math.max(40, width - left - (two ? TWO_RIGHT : EDGE.right));
  const most = Math.max(1, (goal ?? 0) * 1.25, ...bars.map((one) => Math.max(one.ms, one.slowMs ?? 0)));
  const x = (ms: number) => left + (room * ms) / most;
  const height = barsHeight(bars.length);
  const top = (index: number) => EDGE.top + index * BAR_ROW;

  const pointed = at === null ? undefined : bars[at];
  const tipLines = pointed ? [`${pointed.label} ${pointed.said}`, pointed.tip] : [];
  const tipW = tipWidth(tipLines, width);
  // Level with its own row at the right edge, clear of every row's name.
  const tipH = TIP_LINE * tipLines.length + 12;
  const tipX = Math.max(0, width - tipW);
  const tipY = at === null ? 0 : Math.min(Math.max(0, top(at) + BAR_HEIGHT / 2 - tipH / 2), height - tipH);

  return (
    <figure className="chart bars">
      {legend ? (
        <div className="chips" role="group" aria-label="Key">
          <Chip on={false}>
            <span className="key k2" aria-hidden="true" />
            {legend[0]}
          </Chip>
          <Chip on={false}>
            <span className="key k2 slow" aria-hidden="true" />
            {legend[1]}
          </Chip>
        </div>
      ) : null}
      {partsLegend ? (
        <div className="chips" role="group" aria-label="Key">
          {partsLegend.map((word, index) => (
            <Chip key={word} on={false}>
              <span className={`key p${index}`} aria-hidden="true" />
              {word}
            </Chip>
          ))}
        </div>
      ) : null}
      <svg ref={box} className={`r${bars.length}`} width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-label={title} onMouseLeave={() => setAt(null)}>
        {goal !== null ? (
          <>
            <line className="goal" x1={x(goal)} x2={x(goal)} y1={EDGE.top - 6} y2={height - EDGE.bottom} />
            <text className="gl" x={x(goal)} y={EDGE.top - 10} textAnchor="middle">
              {goalLabel}
            </text>
          </>
        ) : null}
        {bars.map((one, index) => {
          const name = fit(one.label, nameRoom - 12, NAME_EM);
          const end = x(one.ms);
          const slowEnd = typeof one.slowMs === "number" ? x(one.slowMs) : null;
          return (
            <g key={one.key} className={`${one.bad ? "bad" : "k2"}${index === at ? " on" : ""}`}>
              <text className="bn" x={0} y={top(index) + BAR_HEIGHT - 3}>
                {name !== one.label ? <title>{one.label}</title> : null}
                {name}
              </text>
              {slowEnd !== null ? <rect className="br slow" x={left} y={top(index)} width={Math.max(2, slowEnd - left)} height={BAR_HEIGHT} rx={3} /> : null}
              {one.parts ? (
                <Parts parts={one.parts} x={x} y={top(index)} />
              ) : (
                <rect className="br" x={left} y={top(index)} width={Math.max(2, end - left)} height={BAR_HEIGHT} rx={3} />
              )}
              <text className="bv" x={Math.max(end, slowEnd ?? 0) + 6} y={top(index) + BAR_HEIGHT - 3}>
                {one.said}
              </text>
            </g>
          );
        })}
        {bars.map((one, index) => (
          <rect
            key={one.key}
            className="hit"
            x={0}
            y={top(index) - (BAR_ROW - BAR_HEIGHT) / 2}
            width={width}
            height={BAR_ROW}
            tabIndex={0}
            role={one.onPress ? "link" : "img"}
            aria-label={`${one.label}: ${one.said}, ${one.tip}`}
            {...(one.onPress
              ? {
                  onClick: one.onPress,
                  onKeyDown: (event: { key: string; preventDefault: () => void }) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    one.onPress?.();
                  },
                }
              : {})}
            onMouseEnter={() => setAt(index)}
            onFocus={() => setAt(index)}
            onBlur={() => setAt(null)}
          />
        ))}
        {pointed ? (
          <g className="tip" transform={`translate(${tipX} ${tipY})`} aria-hidden="true">
            <rect width={tipW} height={tipH} rx={8} />
            {tipLines.map((line, order) => (
              <text key={order} x={10} y={TIP_LINE * (order + 1) + 2} className={order === 0 ? "tb" : "th"}>
                {fit(line, tipW - 20)}
              </text>
            ))}
          </g>
        ) : null}
      </svg>
    </figure>
  );
}
