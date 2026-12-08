import { useState } from "react";

import { Link } from "../link.js";

/** Where some of a step's plans went instead of the next step: its words, how many, and the address that lists them. */
export interface FunnelDrop {
  key: string;
  word: string;
  count: number;
  to: string;
  /** Its list is open under the funnel. */
  on: boolean;
}

/** One bar: its words ("Approved"), how many reached it, and where the ones that went no further went. */
export interface FunnelStep {
  key: string;
  word: string;
  count: number;
  drops: readonly FunnelDrop[];
}

const WIDTH = 640;
const HEIGHT = 220;
const EDGE = { left: 8, right: 8, top: 26, bottom: 30 };

/**
 * A funnel: one bar for each step, drawn as SVG with every length an
 * attribute (the content security policy allows no style written into a
 * page). Pointing at a bar, or tabbing to it, shows its count and where the
 * plans that went no further went, each with how many; under the chart the
 * same reasons are links that list those plans. With no bar above zero it is
 * not drawn.
 */
export function Funnel({ title, steps }: { title: string; steps: readonly FunnelStep[] }) {
  const open = steps.findIndex((step) => step.drops.some((drop) => drop.on));
  const first = steps.findIndex((step) => step.drops.length > 0);
  const [at, setAt] = useState<number | null>(null);
  // The bar whose reasons the links under the chart are: the last one pointed at, else the one whose list is open.
  const [chosen, setChosen] = useState<number | null>(null);
  const most = Math.max(0, ...steps.map((step) => step.count));
  if (steps.length === 0 || most === 0) return null;

  const slot = (WIDTH - EDGE.left - EDGE.right) / steps.length;
  const floor = HEIGHT - EDGE.bottom;
  const barWidth = slot * 0.62;
  const x = (index: number) => EDGE.left + slot * index + (slot - barWidth) / 2;
  const y = (count: number) => EDGE.top + (floor - EDGE.top) * (1 - count / most);
  const point = (index: number) => {
    setAt(index);
    setChosen(index);
  };
  const shownAt = chosen ?? (open >= 0 ? open : first);
  const shown = shownAt >= 0 ? steps[shownAt] : undefined;
  const pointed = at === null ? undefined : steps[at];

  return (
    <figure className="chart funnel">
      <div className="fbox" onMouseLeave={() => setAt(null)}>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group" aria-label={title}>
          <line className="axis" x1={EDGE.left} x2={WIDTH - EDGE.right} y1={floor} y2={floor} />
          {steps.map((step, index) => (
            <g key={step.key} className={index === at ? "on" : undefined}>
              <rect className="br k1" x={x(index)} y={y(step.count)} width={barWidth} height={floor - y(step.count)} rx={4} />
              <text className="fv" x={x(index) + barWidth / 2} y={y(step.count) - 8} textAnchor="middle">
                {step.count}
              </text>
              <text className="fw" x={x(index) + barWidth / 2} y={HEIGHT - 8} textAnchor="middle">
                {step.word}
              </text>
            </g>
          ))}
          {steps.map((step, index) => (
            <rect
              key={step.key}
              className="hit"
              x={EDGE.left + slot * index}
              y={0}
              width={slot}
              height={HEIGHT}
              tabIndex={0}
              role="img"
              aria-label={`${step.word}: ${step.count}${step.drops.length ? `. No further: ${step.drops.map((drop) => `${drop.word} ${drop.count}`).join(", ")}` : ""}`}
              onMouseEnter={() => point(index)}
              onFocus={() => point(index)}
              onBlur={() => setAt(null)}
            />
          ))}
        </svg>
        {pointed && at !== null ? (
          <div className={`ftip at${at}`} aria-hidden="true">
            <b>
              {pointed.word} {pointed.count}
            </b>
            {pointed.drops.map((drop) => (
              <span key={drop.key}>
                {drop.word} {drop.count}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      {shown && shown.drops.length ? (
        <div className="chips" role="group" aria-label={`${shown.word}: went no further`}>
          {shown.drops.map((drop) => (
            <Link key={drop.key} to={drop.to} className={`chip${drop.on ? " on" : ""}`} current={drop.on}>
              {drop.word} {drop.count}
            </Link>
          ))}
        </div>
      ) : null}
    </figure>
  );
}
