import { useState } from "react";

import { Chip } from "./chip.js";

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
}

const WIDTH = 640;
const HEIGHT = 200;
const EDGE = { left: 8, right: 8, top: 12, bottom: 8 };
const TIP_WIDTH = 168;
const TIP_LINE = 16;
const COLOURS = 6;

/**
 * One chart: lines or bars, drawn as SVG with every length an attribute (the
 * content security policy allows no style written into a page). Pointing at,
 * or tabbing to, a step shows its numbers in a tooltip inside the drawing.
 * With more than one series, a chip for each filters it out and back in:
 * this is the account filter. With nothing to plot it is not drawn.
 */
export function Chart({ title, kind, series, points, filter = true }: ChartProps) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [at, setAt] = useState<number | null>(null);
  if (points.length === 0 || series.length === 0) return null;

  const shown = series.filter((name) => !hidden.has(name));
  const colour = (name: string) => `k${(series.indexOf(name) % COLOURS) + 1}`;
  const valueOf = (point: ChartPoint, name: string) => point.values[name] ?? 0;
  const most = Math.max(1, ...points.flatMap((point) => shown.map((name) => valueOf(point, name))));
  const slot = (WIDTH - EDGE.left - EDGE.right) / points.length;
  const floor = HEIGHT - EDGE.bottom;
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
  const tipX = at === null ? 0 : Math.min(Math.max(x(at) - TIP_WIDTH / 2, 0), WIDTH - TIP_WIDTH);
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
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group" aria-label={title} onMouseLeave={() => setAt(null)}>
        <line className="axis" x1={EDGE.left} x2={WIDTH - EDGE.right} y1={floor} y2={floor} />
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
        {points.map((point, index) => (
          <rect
            key={point.label}
            className="hit"
            x={EDGE.left + slot * index}
            y={0}
            width={slot}
            height={HEIGHT}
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
            <rect width={TIP_WIDTH} height={tipHeight} rx={8} />
            <text x={10} y={TIP_LINE + 2} className="th">
              {pointed.label}
            </text>
            {shown.map((name, order) => (
              <text key={name} x={10} y={TIP_LINE * (order + 2) + 2} className={colour(name)}>
                {name} {valueOf(pointed, name)}
              </text>
            ))}
          </g>
        ) : null}
      </svg>
    </figure>
  );
}
