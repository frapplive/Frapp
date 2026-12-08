import { useState } from "react";

import { Link } from "../link.js";
import { FUNNEL_HEIGHT } from "./chart-size.js";
import { fit, fitCount, TIP_LINE, tipWidth } from "./svg-text.js";
import { useWidth } from "./use-width.js";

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

const EDGE = { left: 8, right: 8, top: 26, bottom: 26 };
/** Room above the bars for a count with its share stacked over it, where the two do not fit side by side. */
const STACKED_TOP = 42;
const BAR_MOST = 64;
/** The words under a bar, 12px, and a count over it, 13px semibold: about this many pixels a letter. */
const WORD_EM = 6.6;
const COUNT_EM = 7.6;

/** A step's share of the step before ("95%"; "—" after a step of none), from the second step on. */
function shareOf(steps: readonly FunnelStep[], index: number): string | null {
  if (index === 0) return null;
  const before = steps[index - 1]!.count;
  return before > 0 ? `${Math.round((steps[index]!.count / before) * 100)}%` : "—";
}

/** A step's count with its share ("172 · 95%"). */
function said(steps: readonly FunnelStep[], index: number): string {
  const share = shareOf(steps, index);
  return share === null ? String(steps[index]!.count) : `${steps[index]!.count} · ${share}`;
}

/**
 * A funnel: one bar for each step, drawn as SVG at its box's real width and a
 * fixed height, with every length an attribute (the content security policy
 * allows no style written into a page). Each bar is a muted fill with a full
 * colour top edge, over a faint ghost of the step before, so the drop reads at
 * a glance. Pointing at a bar, or tabbing to it, shows its count and where the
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
  const [box, width] = useWidth<SVGSVGElement>();
  const most = Math.max(0, ...steps.map((step) => step.count));
  if (steps.length === 0 || most === 0) return null;

  const height = FUNNEL_HEIGHT;
  const slot = (width - EDGE.left - EDGE.right) / steps.length;
  // On a narrow card "172 · 95%" would run into the next bar's: the share goes on its own line over the count.
  const stacked = steps.some((_, index) => said(steps, index).length * COUNT_EM > slot - 6);
  const top = stacked ? STACKED_TOP : EDGE.top;
  const floor = height - EDGE.bottom;
  const barWidth = Math.min(BAR_MOST, slot * 0.62);
  const x = (index: number) => EDGE.left + slot * index + (slot - barWidth) / 2;
  const y = (count: number) => top + (floor - top) * (1 - count / most);
  const point = (index: number) => {
    setAt(index);
    setChosen(index);
  };
  const shownAt = chosen ?? (open >= 0 ? open : first);
  const shown = shownAt >= 0 ? steps[shownAt] : undefined;
  const pointed = at === null ? undefined : steps[at];
  const tipLines = pointed ? [pointed, ...pointed.drops] : [];
  const tipW = tipWidth(
    tipLines.map((line) => `${line.word} ${line.count}`),
    width,
  );
  const tipX = at === null ? 0 : Math.min(Math.max(EDGE.left + slot * (at + 0.5) - tipW / 2, 0), width - tipW);

  return (
    <figure className="chart funnel">
      <div className="fbox" onMouseLeave={() => setAt(null)}>
        <svg ref={box} width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-label={title}>
          <line className="axis" x1={EDGE.left} x2={width - EDGE.right} y1={floor} y2={floor} />
          {steps.map((step, index) => {
            const before = index > 0 ? steps[index - 1]!.count : 0;
            const centre = x(index) + barWidth / 2;
            const word = fit(step.word, slot - 6, WORD_EM);
            const share = shareOf(steps, index);
            return (
              <g key={step.key} className={index === at ? "k1 on" : "k1"}>
                {index > 0 ? <rect className="gh" x={x(index)} y={y(before)} width={barWidth} height={floor - y(before)} rx={3} /> : null}
                <rect className="br" x={x(index)} y={y(step.count)} width={barWidth} height={floor - y(step.count)} rx={3} />
                {step.count > 0 ? <rect className="be" x={x(index)} y={y(step.count)} width={barWidth} height={2} /> : null}
                {stacked ? (
                  <>
                    {share === null ? null : (
                      <text className="fs" x={centre} y={y(step.count) - 24} textAnchor="middle">
                        {share}
                      </text>
                    )}
                    <text className="fv" x={centre} y={y(step.count) - 8} textAnchor="middle">
                      {step.count}
                    </text>
                  </>
                ) : (
                  <text className="fv" x={centre} y={y(step.count) - 8} textAnchor="middle">
                    {said(steps, index)}
                  </text>
                )}
                <text className="fw" x={centre} y={height - 8} textAnchor="middle">
                  {word !== step.word ? <title>{step.word}</title> : null}
                  {word}
                </text>
              </g>
            );
          })}
          {steps.map((step, index) => (
            <rect
              key={step.key}
              className="hit"
              x={EDGE.left + slot * index}
              y={0}
              width={slot}
              height={height}
              tabIndex={0}
              role="img"
              aria-label={`${step.word}: ${said(steps, index)}${step.drops.length ? `. No further: ${step.drops.map((drop) => `${drop.word} ${drop.count}`).join(", ")}` : ""}`}
              onMouseEnter={() => point(index)}
              onFocus={() => point(index)}
              onBlur={() => setAt(null)}
            />
          ))}
          {pointed && at !== null ? (
            <g className="tip ftip" transform={`translate(${tipX} 4)`} aria-hidden="true">
              <rect width={tipW} height={TIP_LINE * tipLines.length + 12} rx={8} />
              {tipLines.map((line, order) => (
                <text key={order} x={10} y={TIP_LINE * (order + 1) + 2} className={order === 0 ? "tb" : undefined}>
                  {fitCount(line.word, line.count, tipW - 20)}
                </text>
              ))}
            </g>
          ) : null}
        </svg>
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
