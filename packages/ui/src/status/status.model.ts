import { type SymbolName, symbolOf } from "../symbol/symbol.model";

export type Status =
  "done" | "waiting" | "late" | "excused" | "absent" | "duplicate";
export type StatusGlyphProps = {
  status: Status;
  /** `badge`: on a face's corner. `large`: beside a page's own words. */
  size?: "badge" | "large";
};

/**
 * Late is the same clock as waiting: the word beside or under it tells them
 * apart.
 */
export const STATUSES = {
  done: { tone: "good", symbol: "done" },
  waiting: { tone: "late", symbol: "waiting" },
  late: { tone: "late", symbol: "waiting" },
  excused: { tone: undefined, symbol: "excused" },
  absent: { tone: "bad", symbol: "absent" },
  duplicate: { tone: "late", symbol: "possibleDuplicate" },
} as const satisfies Record<
  Status,
  { tone: "good" | "late" | "bad" | undefined; symbol: SymbolName }
>;

export const statusOf = (status: Status) => {
  const { tone, symbol } = STATUSES[status];
  return { tone, line: symbolOf({ name: symbol }) };
};
