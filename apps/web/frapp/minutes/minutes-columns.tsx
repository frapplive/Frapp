import type { ReactNode } from "react";

/** The last row takes what is left over, so `side` never spreads the other two. */
const ROWS = { gridTemplateRows: "auto 1fr" } as const;

/**
 * How minutes lie on their page, read or written: what happened at the left
 * and what comes of it at the right where the pane has the room, one under
 * another in their order where it hasn't.
 */
export function MinutesColumns({
  first,
  side,
  rest,
}: {
  first: ReactNode;
  /** Tasks, and what is coming up. Without any, the page is one column. */
  side: ReactNode;
  rest?: ReactNode;
}) {
  if (!side) {
    return (
      <div className={PART_CLASS}>
        {first}
        {rest}
      </div>
    );
  }
  return (
    <div className="fr:@container">
      <div
        style={ROWS}
        className="fr:grid fr:grid-cols-1 fr:gap-6 fr:@two-up:grid-cols-2"
      >
        <div className={PART_CLASS}>{first}</div>
        <div className={PART_CLASS + " " + SIDE_CLASS}>{side}</div>
        {rest ? <div className={PART_CLASS}>{rest}</div> : null}
      </div>
    </div>
  );
}

const PART_CLASS = "fr:flex fr:min-w-0 fr:flex-col fr:gap-6";
/** Beside both of the others, not only the first. */
const SIDE_CLASS = "fr:@two-up:row-span-2";
