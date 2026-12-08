import { useId, useState } from "react";

import { CHART_HEIGHT } from "./chart-size.js";
import { Chip } from "./chip.js";
import { fit, fitCount, TIP_LINE, tipWidth } from "./svg-text.js";
import { useWidth } from "./use-width.js";

/** One step along the bottom: its name ("December 4"), and each series' number there. */
export interface ChartPoint {
  label: string;
  values: Readonly<Record<string, number>>;
}

interface ChartProps {
  /** What the chart shows, said to a screen reader. */
  title: string;
  kind: "line" | "bar";
  /** The series in a fixed order, which fixes their colours: an account keeps its colour whatever is filtered out. */
  series: readonly string[];
  points: readonly ChartPoint[];
  /** False where the page filters the series itself (Metrics' account filter, in the address): the chips only name the colours. */
  filter?: boolean;
  /** A dashed line across the plot at this value, with its words at its right end. */
  goal?: { value: number; label: string };
}

const EDGE = { left: 8, right: 8, top: 12, bottom: 24 };
const COLOURS = 6;
/** The dates along the bottom, 11px: about this many pixels a letter, and about one date for every this many pixels. */
const DATE_EM = 6;
const DATE_EVERY = 100;

/** Which steps get a date under them: all when they fit, else the first, the last and evenly spaced ones between. */
function dated(count: number, room: number): number[] {
  const fits = Math.max(2, Math.floor(room / DATE_EVERY));
  if (count <= fits) return [...Array(count).keys()];
  return [...new Set([...Array(fits).keys()].map((order) => Math.round((order * (count - 1)) / (fits - 1))))];
}

/**
 * One chart: lines or bars, drawn as SVG at its box's real width and a fixed
 * height, with every length an attribute (the content security policy allows
 * no style written into a page). The lines and bars are clipped to the plot,
 * with the steps' dates under it. Pointing at,
 * or tabbing to, a step shows its numbers in a tooltip inside the drawing.
 * A goal, when given, is a dashed line across the plot.
 * With more than one series, a chip for each filters it out and back in:
 * this is the account filter. With nothing to plot it is not drawn.
 */
export function Chart({ title, kind, series, points, filter = true, goal }: ChartProps) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [at, setAt] = useState<number | null>(null);
  const [box, width] = useWidth<SVGSVGElement>();
  const clip = `plot${useId().replace(/[^\w-]/g, "")}`;
  if (points.length === 0 || series.length === 0) return null;

  const shown = series.filter((name) => !hidden.has(name));
  const colour = (name: string) => `k${(series.indexOf(name) % COLOURS) + 1}`;
  const valueOf = (point: ChartPoint, name: string) => point.values[name] ?? 0;
  const most = Math.max(1, goal ? goal.value * 1.25 : 0, ...points.flatMap((point) => shown.map((name) => valueOf(point, name))));
  const height = CHART_HEIGHT;
  const room = width - EDGE.left - EDGE.right;
  const slot = room / points.length;
  const floor = height - EDGE.bottom;
  const x = (index: number) => EDGE.left + slot * (index + 0.5);
  const y = (value: number) => EDGE.top + (floor - EDGE.top) * (1 - value / most);
  const toggle = (name: string) =>
    setHidden((before) => {
      const next = new Set(before);
      if (!next.delete(name)) next.add(name);
      return next;
    });

  const pointed = at === null ? undefined : points[at];
  const tipHeight = TIP_LINE * (shown.length + 1) + 12;
  const tipW = pointed ? tipWidth([pointed.label, ...shown.map((name) => `${name} ${valueOf(pointed, name)}`)], width) : 0;
  const tipX = at === null ? 0 : Math.min(Math.max(x(at) - tipW / 2, 0), width - tipW);
  const barWidth = Math.max(1, (slot * 0.7) / Math.max(1, shown.length));

  return (
    <figure className="chart">
      {series.length > 1 ? (
        <div className="chips" role="group" aria-label={filter ? "Show" : "Accounts"}>
          {series.map((name) => (
            <Chip key={name} on={filter && !hidden.has(name)} {...(filter ? { onPress: () => toggle(name) } : {})}>
              <span className={`key ${colour(name)}`} aria-hidden="true" />
              {name}
            </Chip>
          ))}
        </div>
      ) : null}
      <svg ref={box} width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-label={title} onMouseLeave={() => setAt(null)}>
        <defs>
          <clipPath id={clip}>
            <rect x={EDGE.left} y={0} width={room} height={floor + 1} />
          </clipPath>
        </defs>
        <line className="axis" x1={EDGE.left} x2={width - EDGE.right} y1={floor} y2={floor} />
        {dated(points.length, room).map((index) => {
          const label = fit(points[index]!.label, Math.max(slot, DATE_EVERY) - 8, DATE_EM);
          const half = (label.length * DATE_EM) / 2;
          return (
            <text key={index} className="dt" x={Math.min(Math.max(x(index), EDGE.left + half), width - EDGE.right - half)} y={height - 6} textAnchor="middle">
              {label}
            </text>
          );
        })}
        {goal ? (
          <>
            <line className="goal" x1={EDGE.left} x2={width - EDGE.right} y1={y(goal.value)} y2={y(goal.value)} />
            <text className="gl" x={width - EDGE.right} y={y(goal.value) - 4} textAnchor="end">
              {goal.label}
            </text>
          </>
        ) : null}
        <g clipPath={`url(#${clip})`}>
        {kind === "line"
          ? shown.map((name) => (
              <polyline key={name} className={`ln ${colour(name)}`} points={points.map((point, index) => `${x(index)},${y(valueOf(point, name))}`).join(" ")} />
            ))
          : points.flatMap((point, index) =>
              shown.map((name, order) => (
                <rect
                  key={`${index}:${name}`}
                  className={`br ${colour(name)}`}
                  x={x(index) - (barWidth * shown.length) / 2 + barWidth * order}
                  y={y(valueOf(point, name))}
                  width={barWidth}
                  height={floor - y(valueOf(point, name))}
                />
              )),
            )}
        </g>
        {points.map((point, index) => (
          <rect
            key={point.label}
            className="hit"
            x={EDGE.left + slot * index}
            y={0}
            width={slot}
            height={height}
            tabIndex={0}
            role="img"
            aria-label={`${point.label}: ${shown.map((name) => `${name} ${valueOf(point, name)}`).join(", ")}`}
            onMouseEnter={() => setAt(index)}
            onFocus={() => setAt(index)}
            onBlur={() => setAt(null)}
          />
        ))}
        {pointed && at !== null ? (
          <g className="tip" transform={`translate(${tipX} 4)`} aria-hidden="true">
            <line className="at" x1={x(at) - tipX} x2={x(at) - tipX} y1={tipHeight} y2={floor - 4} />
            <rect width={tipW} height={tipHeight} rx={8} />
            <text x={10} y={TIP_LINE + 2} className="th">
              {fit(pointed.label, tipW - 20)}
            </text>
            {shown.map((name, order) => (
              <text key={name} x={10} y={TIP_LINE * (order + 2) + 2} className={colour(name)}>
                {fitCount(name, valueOf(pointed, name), tipW - 20)}
              </text>
            ))}
          </g>
        ) : null}
      </svg>
    </figure>
  );
}
