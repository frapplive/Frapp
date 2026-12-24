import { useId, useState } from "react";

import { CHART_HEIGHT } from "./chart-size.js";
import { Chip } from "./chip.js";
import { fit, fitCount, TIP_LINE, tipWidth } from "./svg-text.js";
import { useWidth } from "./use-width.js";

/** One step along the bottom: its name ("December 4"), and each series' number there. */
export interface ChartPoint {
  label: string;
  values: Readonly<Record<string, number>>;
  /** More lines for the step's tooltip and its name, after its numbers ("120 requests", "3 members active"). */
  said?: readonly string[];
}

interface ChartProps {
  /** What the chart shows, said to a screen reader. */
  title: string;
  kind: "line" | "bar";
  /** The series in a fixed order, which fixes their colours: an account keeps its colour whatever is filtered out. */
  series: readonly string[];
  points: readonly ChartPoint[];
  /** False where the page filters the series itself (Shipping's account filter, in the address): the chips only name the colours. */
  filter?: boolean;
  /** A dashed line across the plot at this value, with its words at its right end. */
  goal?: { value: number; label: string };
  /** Bars only: one bar a step with the series stacked in it, in their order from the bottom, in place of side by side. */
  stacked?: boolean;
  /**
   * Shaded spans behind the plot, each in its series' colour (an account out of usage): `from` and `to` are along the
   * steps, 0 the first step's start and n the last one's end. Pointing at a step names the spans over it.
   */
  bands?: readonly { series: string; from: number; to: number; said: string }[];
  /** Said after each number in the tooltip and to a screen reader: "%" for shares. */
  suffix?: string;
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
 * A goal, when given, is a dashed line across the plot. Stacked bars draw
 * the series one over another in a single bar a step, and bands shade spans
 * behind the plot in a series' colour, named in the step's tooltip.
 * With more than one series, a chip for each filters it out and back in:
 * this is the account filter. With nothing to plot it is not drawn.
 */
export function Chart({ title, kind, series, points, filter = true, goal, stacked = false, bands = [], suffix = "" }: ChartProps) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [at, setAt] = useState<number | null>(null);
  const [box, width] = useWidth<SVGSVGElement>();
  const clip = `plot${useId().replace(/[^\w-]/g, "")}`;
  if (points.length === 0 || series.length === 0) return null;

  const shown = series.filter((name) => !hidden.has(name));
  const colour = (name: string) => `k${(series.indexOf(name) % COLOURS) + 1}`;
  const valueOf = (point: ChartPoint, name: string) => point.values[name] ?? 0;
  const stack = stacked && kind === "bar";
  const tallest = stack ? points.map((point) => shown.reduce((sum, name) => sum + valueOf(point, name), 0)) : points.flatMap((point) => shown.map((name) => valueOf(point, name)));
  const most = Math.max(1, goal ? goal.value * 1.25 : 0, ...tallest);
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

  const along = (step: number) => EDGE.left + slot * step;
  const shaded = bands.filter((band) => shown.includes(band.series) && band.to > band.from);
  // The spans over a step: what its tooltip and its name add.
  const over = (index: number) => shaded.filter((band) => band.from < index + 1 && band.to > index);
  const said = (point: ChartPoint, name: string) => `${name} ${valueOf(point, name)}${suffix}`;

  const pointed = at === null ? undefined : points[at];
  const tipLines = pointed && at !== null ? [pointed.label, ...shown.map((name) => said(pointed, name)), ...over(at).map((band) => band.said), ...(pointed.said ?? [])] : [];
  const tipHeight = TIP_LINE * tipLines.length + 12;
  const tipW = pointed ? tipWidth(tipLines, width) : 0;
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
        {shaded.map((band, index) => (
          <g key={`band${index}`} className={`band ${colour(band.series)}`}>
            <rect x={along(band.from)} y={EDGE.top - 6} width={Math.max(1, along(band.to) - along(band.from))} height={floor - EDGE.top + 6} />
            <line x1={along(band.from)} x2={along(band.to)} y1={EDGE.top - 6} y2={EDGE.top - 6} />
          </g>
        ))}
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
          : stack
            ? points.flatMap((point, index) => {
                let base = 0;
                const width = Math.max(1, slot * 0.6);
                return shown.map((name) => {
                  const value = valueOf(point, name);
                  const top = y(base + value);
                  const bar = <rect key={`${index}:${name}`} className={`br ${colour(name)}`} x={x(index) - width / 2} y={top} width={width} height={y(base) - top} />;
                  base += value;
                  return bar;
                });
              })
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
            key={index}
            className="hit"
            x={EDGE.left + slot * index}
            y={0}
            width={slot}
            height={height}
            tabIndex={0}
            role="img"
            aria-label={[`${point.label}: ${shown.map((name) => said(point, name)).join(", ")}`, ...over(index).map((band) => band.said), ...(point.said ?? [])].join(". ")}
            onMouseEnter={() => setAt(index)}
            onFocus={() => setAt(index)}
            onBlur={() => setAt(null)}
          />
        ))}
        {pointed && at !== null ? (
          <g className="tip" transform={`translate(${tipX} 4)`} aria-hidden="true">
            <line className="at" x1={x(at) - tipX} x2={x(at) - tipX} y1={tipHeight} y2={floor - 4} />
            <rect width={tipW} height={tipHeight} rx={8} />
            {tipLines.map((line, order) => {
              const name = order > 0 && order <= shown.length ? shown[order - 1] : undefined;
              return (
                <text key={order} x={10} y={TIP_LINE * (order + 1) + 2} className={order === 0 ? "th" : name ? colour(name) : "tb"}>
                  {name && pointed ? fitCount(name, `${valueOf(pointed, name)}${suffix}`, tipW - 20) : fit(line, tipW - 20)}
                </text>
              );
            })}
          </g>
        ) : null}
      </svg>
    </figure>
  );
}
