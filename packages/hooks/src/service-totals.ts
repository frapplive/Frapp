import { formatMinutesRounded } from "@repo/formatting";

/**
 * The numbers at the top of the member's own service hours, web's Service
 * hours panel (#4669, #5950) and the phone's Service hours screen (#5579): the
 * viewer's approved hours this semester and all time, and what is still
 * waiting on review. One copy, so the two apps read the same three figures in
 * the same words.
 *
 * Approved only for the two totals, as Directory's standings count: pending
 * time isn't credited yet, so it stands beside them rather than inside them.
 */
export type OwnServiceTotals = {
  /** `null` while the semester's start is unknown (loading, or its read failed). */
  semesterMinutes: number | null;
  allTimeMinutes: number;
  pendingMinutes: number;
  pendingCount: number;
};

type TotalsEntry = { status: string; date: string; duration_minutes: number };

/**
 * `semesterStart` is the first day of this semester as `YYYY-MM-DD`
 * (`serviceSemesterStartDate`), `null` for a chapter that never rolled over
 * (this semester is all time), and `undefined` while it is unknown. Entries are
 * the viewer's own; the caller filters them.
 */
export function ownServiceTotals(
  entries: readonly TotalsEntry[],
  semesterStart: string | null | undefined,
): OwnServiceTotals {
  let allTimeMinutes = 0;
  let semesterMinutes = 0;
  let pendingMinutes = 0;
  let pendingCount = 0;
  for (const entry of entries) {
    const minutes = Number.isFinite(entry.duration_minutes)
      ? entry.duration_minutes
      : 0;
    if (entry.status === "PENDING") {
      pendingMinutes += minutes;
      pendingCount += 1;
    } else if (entry.status === "APPROVED") {
      allTimeMinutes += minutes;
      // Bare `YYYY-MM-DD` on both sides, so a string compare is a date compare
      // and no time zone can move an entry across the line.
      if (
        semesterStart === null ||
        (semesterStart !== undefined &&
          entry.date.slice(0, 10) >= semesterStart)
      ) {
        semesterMinutes += minutes;
      }
    }
  }
  return {
    semesterMinutes: semesterStart === undefined ? null : semesterMinutes,
    allTimeMinutes,
    pendingMinutes,
    pendingCount,
  };
}

export type OwnServiceStat = {
  label: "This semester" | "All time" | "Pending";
  /** The figure, `"1h 30m"`; `null` while it can't be said (drawn as a dash). */
  value: string | null;
  /** The muted line under it: "approved", "2 entries", "Couldn't load". */
  detail: string | null;
  /** What a screen reader says for the stat as a whole. */
  spoken: string;
};

/**
 * The three stats, in order, as both apps draw them. `ready` is false while
 * the viewer's entries load, so no stat reads 0 before they arrive;
 * `semesterUnreadable` is the semester archives' read failing.
 */
export function ownServiceStats(
  totals: OwnServiceTotals,
  { ready, semesterUnreadable }: { ready: boolean; semesterUnreadable: boolean },
): OwnServiceStat[] {
  const semester =
    ready && totals.semesterMinutes !== null
      ? formatMinutesRounded(totals.semesterMinutes)
      : null;
  const allTime = ready ? formatMinutesRounded(totals.allTimeMinutes) : null;
  const pending = ready ? formatMinutesRounded(totals.pendingMinutes) : null;
  const entries = `${totals.pendingCount} ${totals.pendingCount === 1 ? "entry" : "entries"}`;
  return [
    {
      label: "This semester",
      value: semester,
      detail: !ready
        ? null
        : semester === null
          ? semesterUnreadable
            ? "Couldn't load"
            : null
          : "approved",
      spoken:
        semester === null
          ? "This semester"
          : `${semester} approved this semester`,
    },
    {
      label: "All time",
      value: allTime,
      detail: ready ? "approved" : null,
      spoken: allTime === null ? "All time" : `${allTime} approved all time`,
    },
    {
      label: "Pending",
      value: pending,
      detail: ready ? entries : null,
      spoken: pending === null ? "Pending" : `${pending} pending, ${entries}`,
    },
  ];
}
