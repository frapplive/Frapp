import type { ReactNode } from "react";

import { Link } from "../link.js";
import type { MetricsChange } from "../routes.js";

type TileChange = MetricsChange;

const ARROW: Record<TileChange["dir"], string> = { up: "▲", down: "▼", same: "■" };

/**
 * One figure in a raised tile: its name, the big figure, its change against
 * the period before (an arrow, coloured good or bad, and its words), and a
 * quieter line under it. With `to`, the whole tile is a link. Every word comes
 * from the server; the arrow is only a symbol, and its words say it.
 */
export function Tile({ word, figure, change, sub, to }: { word: string; figure: string; change: TileChange | null; sub: ReactNode; to?: string | null }) {
  const inner = (
    <>
      <span className="tw">{word}</span>
      <b className="tf">{figure}</b>
      {change ? (
        <span className={`tc${change.good === null ? "" : change.good ? " good" : " bad"}`}>
          <span aria-hidden="true">{ARROW[change.dir]}</span> {change.word}
        </span>
      ) : null}
      {sub ? <span className="ts">{sub}</span> : null}
    </>
  );
  return to ? (
    <Link to={to} className="tile on" aria-label={`${word}: ${figure}. ${change ? `${change.word}. ` : ""}${typeof sub === "string" ? sub : ""}`.trim()}>
      {inner}
    </Link>
  ) : (
    <div className="tile">{inner}</div>
  );
}
