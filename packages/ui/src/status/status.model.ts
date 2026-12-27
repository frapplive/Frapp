export type Status =
  "done" | "waiting" | "late" | "excused" | "absent" | "duplicate";
export type StatusGlyphProps = {
  status: Status;
  /** `badge`: on a face's corner. `large`: beside a page's own words. */
  size?: "badge" | "large";
};

const RING = "M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0z";
const CLOCK = "M12 6v6l4 2";
const TWO_RINGS =
  "M8 9a7 7 0 1 0 14 0a7 7 0 1 0 -14 0zM2 15a7 7 0 1 0 14 0a7 7 0 1 0 -14 0z";

/**
 * Late is the same clock as waiting: the word beside or under it tells them
 * apart. Two of one thing has no ring round it; its circles are the picture.
 */
export const STATUSES = {
  done: { tone: "good", d: `${RING}M16 9l-5.5 5.5L8 12` },
  waiting: { tone: "late", d: `${RING}${CLOCK}` },
  late: { tone: "late", d: `${RING}${CLOCK}` },
  excused: { tone: undefined, d: `${RING}M8 12h8` },
  absent: { tone: "bad", d: `${RING}M15 9l-6 6M9 9l6 6` },
  duplicate: { tone: "late", d: TWO_RINGS },
} as const satisfies Record<
  Status,
  { tone: "good" | "late" | "bad" | undefined; d: string }
>;
export const STATUS_BOX = "0 0 24 24";
