import {
  councilSeasonEnded,
  councilSeasonOpened,
  councilSeasonStanding,
  type CouncilSeason,
  type CouncilStat,
} from "@repo/hooks/council-recruitment";

export type SeasonCardProps = {
  season: CouncilSeason;
  /** Its numbers, each over its word: "66 signed up". */
  stats: readonly CouncilStat[];
  now: Date;
};

/** What the card holds, worked out once for both drawings. */
export type SeasonDrawn = {
  term: string;
  stats: readonly (Omit<CouncilStat, "value"> & { value: number | null })[];
  /** `gone` is `null` until it is known where today is. */
  line: {
    gone: number | null;
    bids: { start: number; width: number } | null;
  } | null;
  opened: string | null;
  standing: string;
};

const between = (at: number, from: number, to: number) =>
  Math.min(1, Math.max(0, (at - from) / (to - from)));

/** Where today is between a season's first and last day, and its bids' days. */
export function seasonCardDrawn({
  season,
  stats,
  now,
}: SeasonCardProps): SeasonDrawn {
  const from = Date.parse(season.opens_at);
  const to = Date.parse(season.closes_at);
  const at = (day: string | null) =>
    day === null ? null : between(Date.parse(day), from, to);
  const start = at(season.bid_window_opens_at);
  const end = at(season.bid_window_closes_at);
  return {
    term: season.term,
    stats,
    /** A season that is over has no line to be anywhere on. */
    line: councilSeasonEnded(season, now)
      ? null
      : {
          gone: between(now.getTime(), from, to),
          bids:
            start === null || end === null
              ? null
              : { start, width: end - start },
        },
    opened: councilSeasonOpened(season, now),
    standing: councilSeasonStanding(season, now),
  };
}

/** Holds a line open, so nothing moves when its words come. */
export const BLANK = "\u00a0";

/** The card while its season loads. */
export const SEASON_COMING: SeasonDrawn = {
  term: BLANK,
  stats: [0, 1, 2, 3].map((at) => ({
    key: `coming-${at}`,
    value: null,
    label: BLANK,
  })),
  line: { gone: null, bids: null },
  opened: null,
  standing: BLANK,
};
