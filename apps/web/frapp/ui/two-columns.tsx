import type { ReactNode } from "react";
import { cn } from "./cn";

/** The last row takes what is left over, so `side` never spreads the other two. */
const ROWS = { gridTemplateRows: "auto 1fr" } as const;

/**
 * A page's parts in two columns where it has the room, each as tall as what is
 * in it: `first` with `rest` under it, and `side` beside both. A narrower page
 * reads them one under another, in that order. Settings' pages and a
 * meeting's minutes lie this way.
 *
 * With nothing in `first` or nothing in `side`, the other takes the whole
 * width: half a page is never left empty.
 */
export function TwoColumns({
  first,
  side,
  rest,
  coming = false,
}: {
  first: ReactNode;
  side: ReactNode;
  rest?: ReactNode;
  /**
   * `first` is still being read and may land taller than its bars, so nothing
   * is drawn under it to move.
   */
  coming?: boolean;
}) {
  return (
    <div className="fr:@container">
      <div
        style={ROWS}
        className="fr:grid fr:grid-cols-1 fr:gap-6 fr:@two-up:grid-cols-2 fr:has-[>:nth-child(-n+2):empty]:grid-cols-1"
      >
        <div className={PART_CLASS}>{first}</div>
        <div
          className={cn(
            PART_CLASS,
            "fr:@two-up:row-span-2",
            coming && "fr:@max-two-up:hidden",
          )}
        >
          {side}
        </div>
        {rest && !coming ? <div className={PART_CLASS}>{rest}</div> : null}
      </div>
    </div>
  );
}

/**
 * In one column the parts are the page's own rows, so one of them can ask to
 * come last there.
 */
const PART_CLASS =
  "fr:contents fr:@two-up:flex fr:@two-up:min-w-0 fr:@two-up:flex-col fr:@two-up:gap-6 fr:empty:hidden";
