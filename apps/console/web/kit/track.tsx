import type { WorkStop, WorkSymbol } from "../routes.js";
import { Icon, type IconName } from "./icon.js";

/**
 * A row's track (#7420): six stops, Plan · Yes · Build · PR · Checks · Merged. A done stop is filled, the one it is on
 * now has a yellow ring, one waiting on the reader is solid yellow, and a broken one is red. It is one image to a
 * screen reader, named stop by stop in the server's words.
 */
export function Track({ stops, words }: { stops: readonly WorkStop[]; words: string }) {
  return (
    <span className="trk" role="img" aria-label={words} title={words}>
      {stops.map((stop) => (
        <span key={stop.name} className={`stp ${stop.state}`}>
          <span className="dot" aria-hidden="true" />
          <span className="sn" aria-hidden="true">
            {stop.name}
          </span>
        </span>
      ))}
    </span>
  );
}

/** Each symbol's drawing: a plan's page, the pull request's own icon in its state's colour, or an agent's clock. */
const SYMBOL_ICON: Record<WorkSymbol, IconName> = {
  plan: "plan",
  pr_open: "pulls",
  pr_draft: "pulls",
  pr_bad: "pulls",
  pr_queue: "pulls",
  pr_merged: "merged",
  agent: "clock",
};

/** A row's left symbol, named with the server's word. */
export function WorkIcon({ symbol, word }: { symbol: WorkSymbol; word: string }) {
  return (
    <span className={`wi ${symbol}`}>
      <Icon name={SYMBOL_ICON[symbol]} label={word} />
    </span>
  );
}
