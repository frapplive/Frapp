"use client";

import { useCallback, useMemo } from "react";
import {
  formatMinutesRounded,
  formatPoints,
  localIsoDate,
} from "@repo/formatting";
import {
  DEFAULT_POINT_WORDS,
  POINTS_PERIOD_LABELS,
  type PointWords,
} from "@repo/validation";
import { useLeaderboard } from "./use-points";
import { useSemesters, type SemesterArchive } from "./use-semesters";
import {
  serviceSemesterStartDate,
  useServiceLeaderboard,
} from "./use-service-entries";

/**
 * Standings (#5950): the chapter ranked by points or by approved service
 * hours over a period, drawn in the Directory on web and on the phone as a
 * sort of the member list, never as a page of its own. One model, so both
 * apps rank, tie and word a standing the same way.
 */

function asList<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

/**
 * The first day of this semester for the service reads, from the chapter's
 * semester archives (`GET /v1/semesters`, `members:view`): a `YYYY-MM-DD`,
 * `null` for a chapter that never rolled over (this semester is all time),
 * or `undefined` while the archives are unread or failed.
 */
export function useServiceSemesterStart(): {
  start: string | null | undefined;
  isError: boolean;
  refetch: () => void;
} {
  const semesters = useSemesters();
  const start = useMemo(() => {
    if (!Array.isArray(semesters.data)) return undefined;
    return serviceSemesterStartDate(semesters.data as SemesterArchive[]);
  }, [semesters.data]);
  return {
    start,
    isError: semesters.isError,
    refetch: () => void semesters.refetch(),
  };
}

/** What a standings sort ranks the chapter by. */
export type StandingsMetric = "points" | "service";

/**
 * The live periods a standings sort can count over, the current one first;
 * their words are the member's own points periods' (`POINTS_PERIOD_LABELS`).
 */
export const STANDINGS_WINDOWS = (["semester", "month", "all"] as const).map(
  (value) => ({ value, label: POINTS_PERIOD_LABELS[value] }),
);

type LiveWindow = (typeof STANDINGS_WINDOWS)[number]["value"];

/** The period standings open on (`spec/behavior/points.md` § Standings). */
export const DEFAULT_STANDINGS_WINDOW: LiveWindow = "semester";

const isLiveWindow = (value: string): value is LiveWindow =>
  STANDINGS_WINDOWS.some((window) => window.value === value);

/**
 * Where "This month" starts for the service board, `YYYY-MM-DD` in the
 * viewer's zone: the same day one calendar month back, the rolling month the
 * points board counts on the server (`resolveWindowSince('month')`), so one
 * label never means two periods in the same sort.
 */
export function rollingMonthStart(now: Date): string {
  const start = new Date(now);
  start.setMonth(start.getMonth() - 1);
  return localIsoDate(start);
}

/**
 * Each member's place on a board that arrives sorted by total, highest first.
 * Equal totals share a place (1, 1, 3), the way the phone counts it: a new
 * chapter's board is its whole roster at 0, and numbering that 1 to 40 would
 * rank people who haven't started.
 */
export function rankStandings(
  rows: readonly { user_id: string; total: number }[],
): Map<string, { rank: number; total: number }> {
  const sorted = [...rows].sort((a, b) => b.total - a.total);
  const places = new Map<string, { rank: number; total: number }>();
  let rank = 0;
  sorted.forEach((row, index) => {
    if (index === 0 || row.total !== sorted[index - 1]?.total) rank = index + 1;
    places.set(row.user_id, { rank, total: row.total });
  });
  return places;
}

export type Standings = {
  /** The periods the sort offers, archived semesters after the live ones. */
  windowOptions: readonly { value: string; label: string }[];
  /** The period in force: `window`, or the default when it doesn't apply. */
  window: string;
  /** A member's total in the period; 0 for one who isn't on the board. */
  totalOf: (userId: string) => number;
  /**
   * A member's place in the chapter, never renumbered by a search or a
   * filter: rank belongs to the board, not to the rows on screen. `null` for
   * a member at 0 or less in the period: a place tied for last says nothing
   * a member can act on, and a fined member isn't numbered below the ones
   * who haven't started, so their row lists after the ranked ones, unnumbered.
   */
  rankOf: (userId: string) => number | null;
  /**
   * How many members share that member's place, them included: 1 alone, 0
   * unranked. A list draws a shared place's number once, on the first of
   * them, and says the tie to a screen reader on each (#5579).
   */
  tiedOf: (userId: string) => number;
  /**
   * Whether the board lists them. The points board leaves out a member their
   * roles leave out of points until they have some (#8816), and one it leaves
   * out isn't at 0: they have no figure.
   */
  onBoard: (userId: string) => boolean;
  /** How many the board lists: what a place is out of. */
  size: number;
  /** The total as the row prints it: "45 points", "2h 30m". */
  figure: (total: number) => string;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
};

/**
 * The Directory's standings: the chapter ranked by points or by approved
 * service hours over a period, read from the two boards that had pages of
 * their own (`GET /v1/points/leaderboard`, `GET
 * /v1/service-entries/leaderboard`). `metric` is `null` under any other sort,
 * and then nothing is read.
 *
 * Archived semesters are a period for points only: the points board takes an
 * archive id, the service board a date range it has no archive for.
 */
export function useStandings(
  metric: StandingsMetric | null,
  requestedWindow: string,
  /** The chapter's word for points (#7551); today's Directory keeps "points". */
  words: PointWords = DEFAULT_POINT_WORDS,
): Standings {
  const semestersQuery = useSemesters();
  const archives = useMemo(
    () => asList<SemesterArchive>(semestersQuery.data),
    [semestersQuery.data],
  );
  const windowOptions = useMemo(
    () =>
      metric === "points"
        ? [
            ...STANDINGS_WINDOWS,
            ...archives.map((archive) => ({
              value: archive.id,
              label: archive.label,
            })),
          ]
        : STANDINGS_WINDOWS,
    [metric, archives],
  );
  const window = windowOptions.some((o) => o.value === requestedWindow)
    ? requestedWindow
    : DEFAULT_STANDINGS_WINDOW;
  const live = isLiveWindow(window);

  const pointsQuery = useLeaderboard(
    live ? window : "all",
    live ? undefined : window,
    { enabled: metric === "points" },
  );

  // This semester waits for its start day; a chapter that never rolled over
  // (`null`) reads the same board as All time, with no bound.
  const semester = useServiceSemesterStart();
  const waitingOnSemester =
    metric === "service" &&
    window === "semester" &&
    semester.start === undefined;
  const range =
    window === "semester"
      ? semester.start
        ? { start_date: semester.start }
        : {}
      : window === "month"
        ? { start_date: rollingMonthStart(new Date()) }
        : {};
  const serviceQuery = useServiceLeaderboard(range, {
    enabled: metric === "service" && !waitingOnSemester,
  });

  const places = useMemo(() => {
    if (metric === "points") {
      return rankStandings(
        asList<{ user_id?: unknown; total?: unknown }>(pointsQuery.data).filter(
          (row): row is { user_id: string; total: number } =>
            typeof row.user_id === "string" && typeof row.total === "number",
        ),
      );
    }
    if (metric === "service") {
      return rankStandings(
        (serviceQuery.data ?? []).map((row) => ({
          user_id: row.user_id,
          total: row.total_minutes,
        })),
      );
    }
    return new Map<string, { rank: number; total: number }>();
  }, [metric, pointsQuery.data, serviceQuery.data]);

  // Stable while the board is: the list memoises its order on these.
  const totalOf = useCallback(
    (userId: string) => places.get(userId)?.total ?? 0,
    [places],
  );
  const rankOf = useCallback(
    (userId: string) => {
      const place = places.get(userId);
      return place && place.total > 0 ? place.rank : null;
    },
    [places],
  );
  const onBoard = useCallback((userId: string) => places.has(userId), [places]);
  const tiedOf = useMemo(() => {
    const sharing = new Map<number, number>();
    for (const place of places.values()) {
      if (place.total > 0)
        sharing.set(place.rank, (sharing.get(place.rank) ?? 0) + 1);
    }
    return (userId: string) => {
      const place = places.get(userId);
      return place && place.total > 0 ? (sharing.get(place.rank) ?? 1) : 0;
    };
  }, [places]);
  const figure = useCallback(
    (total: number) =>
      metric === "service"
        ? formatMinutesRounded(total)
        : formatPoints(total, words),
    [metric, words],
  );

  const query = metric === "service" ? serviceQuery : pointsQuery;
  return {
    windowOptions,
    window,
    totalOf,
    rankOf,
    tiedOf,
    onBoard,
    size: places.size,
    figure,
    isLoading:
      metric !== null &&
      (query.isLoading || (waitingOnSemester && !semester.isError)),
    isError:
      metric !== null &&
      ((query.isError && query.data === undefined) ||
        (waitingOnSemester && semester.isError)),
    refetch: () => {
      if (waitingOnSemester) semester.refetch();
      void query.refetch();
    },
  };
}

/**
 * Whether a list row draws its place's number: only the first row of a shared
 * place does, so a tie reads "#3" once rather than eleven times (#5579).
 * `previousRank` is the rank of the row drawn just above, `null` for none.
 */
export function drawsRank(
  rank: number | null,
  previousRank: number | null,
): boolean {
  return rank !== null && rank !== previousRank;
}

/**
 * A shared place in words, the one wording every surface uses (#5579):
 * `tieWords` is what a row or a place shows beside the number ("11 tied"),
 * `tieSpoken` what a screen reader hears after it ("tied with 10 others").
 * Both `null` for a place held alone.
 */
export function tieWords(tied: number): string | null {
  return tied > 1 ? `${tied} tied` : null;
}

export function tieSpoken(tied: number): string | null {
  const others = tied - 1;
  return others > 0
    ? `tied with ${others} ${others === 1 ? "other" : "others"}`
    : null;
}

/** A ranked row's words for a screen reader: "ranked 3, tied with 10 others". */
export function rankSpoken(rank: number | null, tied: number): string | null {
  if (rank === null) return null;
  const tie = tieSpoken(tied);
  return tie ? `ranked ${rank}, ${tie}` : `ranked ${rank}`;
}
