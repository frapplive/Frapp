export type Status =
  "done" | "waiting" | "late" | "excused" | "absent" | "duplicate";
export type StatusGlyphProps = {
  status: Status;
  /** `badge`: on a face's corner. `large`: beside a page's own words. */
  size?: "badge" | "large";
};

const CLOCK = "M12 7.5V12l3 2";
const RING = "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18";
const TWO_RINGS =
  "M9 2a7 7 0 1 0 0 14a7 7 0 1 0 0-14M15 8a7 7 0 1 0 0 14a7 7 0 1 0 0-14";

/**
 * Late is the same clock as waiting: the word beside or under it tells them
 * apart. Two of one thing has no ring round it; its circles are the picture.
 */
export const STATUSES = {
  done: { tone: "good", d: `${RING}M8 12.4l2.8 2.8L16 9.6` },
  waiting: { tone: "late", d: `${RING}${CLOCK}` },
  late: { tone: "late", d: `${RING}${CLOCK}` },
  excused: { tone: undefined, d: `${RING}M8 12h8` },
  absent: { tone: "bad", d: `${RING}M9 9l6 6M15 9l-6 6` },
  duplicate: { tone: "late", d: TWO_RINGS },
} as const satisfies Record<
  Status,
  { tone: "good" | "late" | "bad" | undefined; d: string }
>;
export const STATUS_BOX = "0 0 24 24";
