import { isRushCandidateStale, isRushFollowUpDue } from "@repo/validation";
import {
  RUSH_BID_STATE_WORDS,
  rushBoardColumns,
  rushCandidatesByColumn,
  rushOpenColumns,
  rushProspectCounts,
  rushStanding,
  type RushStageView,
} from "./rush-pipeline";
import type { RushPipelineCandidate } from "./use-rush-pipeline";

/**
 * The recruitment dashboard (#5973, `spec/behavior/rush.md` § Funnel,
 * `ifc-recruitment.md` § Dashboard), worked out from the same pipeline read
 * the board draws, so every number here is a count of cards the board shows:
 * the funnel is the board's columns, in the chapter's order.
 *
 * Vote counts and rating averages come only from a pipeline read made with
 * `rush:view_results`, which is the only read that carries them (#4084), so
 * `results` is null for everyone else.
 *
 * Shared by web's Summary and the phone's Summary chip so both say the same.
 * Eligibility, sources and the next council date join when the slices that
 * record them land (`ifc-recruitment.md` § Phasing).
 */
export interface RushDashboard {
  /** One row per board column: its name and how many prospects it holds. */
  funnel: RushFunnelRow[];
  /** Prospects neither closed nor joined, the header's count. */
  open: number;
  /** Open prospects nobody has contacted for the chapter's stale days. */
  needsFollowUp: number;
  /** Follow-ups due today or earlier, whoever they are for. */
  followUpsDue: number;
  /** Open prospects the viewer owns. */
  mine: number;
  /** Everyone given a bid, whatever came after: joined and said no count. */
  bidsGiven: number;
  joined: number;
  /** Null without `rush:view_results`. */
  results: RushDashboardResults | null;
}

export interface RushFunnelRow {
  id: string;
  label: string;
  count: number;
}

export interface RushDashboardResults {
  /** Open prospects with at least one rating, highest average first. */
  topRated: RushRankedProspect[];
  /** Open prospects with at least one vote, most votes first. */
  mostVotes: RushRankedProspect[];
}

export interface RushRankedProspect {
  id: string;
  display_name: string;
  /** The average (1 to 5) or the vote count. */
  value: number;
  /** How many rated; equal to `value` for votes. */
  count: number;
}

/** How many prospects each ranked list shows. */
const RUSH_DASHBOARD_TOP = 5;

export function rushDashboard(
  stages: readonly RushStageView[],
  candidates: readonly RushPipelineCandidate[],
  options: {
    viewerId: string | null;
    staleDays: number;
    today: string;
    /** `rush:view_results`: whether to show the results at all. */
    viewResults: boolean;
  },
): RushDashboard {
  const columns = rushBoardColumns(stages, candidates);
  const byColumn = rushCandidatesByColumn(columns, candidates);
  const counts = rushProspectCounts(stages, candidates);
  const open = candidates.filter((c) => {
    const standing = rushStanding(c, stages);
    return standing === "open" || standing === "given";
  });

  const funnel = rushOpenColumns(columns).map((column) => ({
    id: column.id,
    label: column.label,
    count: byColumn.get(column.id)?.length ?? 0,
  }));

  const hasResults =
    options.viewResults &&
    candidates.some(
      (c) => c.rating_average !== undefined || c.vote_count !== undefined,
    );

  return {
    funnel,
    open: counts.open,
    needsFollowUp: open.filter((c) =>
      isRushCandidateStale(c, options.staleDays, options.today),
    ).length,
    followUpsDue: open.filter((c) => isRushFollowUpDue(c, options.today))
      .length,
    mine:
      options.viewerId === null
        ? 0
        : open.filter((c) => c.owner_id === options.viewerId).length,
    bidsGiven: candidates.filter((c) => c.bid_extended_at !== null).length,
    joined: counts.joined,
    results: hasResults
      ? {
          topRated: rank(
            open,
            (c) => c.rating_average ?? null,
            (c) => c.rating_count ?? 0,
          ),
          mostVotes: rank(
            open,
            (c) => (c.vote_count ? c.vote_count : null),
            (c) => c.vote_count ?? 0,
          ),
        }
      : null,
  };
}

function rank(
  candidates: readonly RushPipelineCandidate[],
  valueOf: (c: RushPipelineCandidate) => number | null,
  countOf: (c: RushPipelineCandidate) => number,
): RushRankedProspect[] {
  return candidates
    .flatMap((c) => {
      const value = valueOf(c);
      return value === null
        ? []
        : [
            {
              id: c.id,
              display_name: c.display_name,
              value,
              count: countOf(c),
            },
          ];
    })
    .sort(
      (a, b) =>
        b.value - a.value ||
        b.count - a.count ||
        a.display_name.localeCompare(b.display_name),
    )
    .slice(0, RUSH_DASHBOARD_TOP);
}

/** The dashboard's section titles, shared by both apps. */
export const RUSH_DASHBOARD_TITLES = {
  funnel: "By stage",
  topRated: "Top rated",
  mostVotes: "Most votes",
} as const;

/** One tile on the new look's Summary (R14Summary). */
export interface RushSummaryStat {
  key: "open" | "needsFollowUp" | "followUpsDue" | "bidsGiven" | "joined";
  label: string;
  value: number;
}

/**
 * The new look's Summary tiles (R14Summary), in its order and words, for web
 * and the phone alike. R14Summary says "Due today"; the count is every
 * follow-up due today or earlier, so it says "Follow-ups due".
 */
export function rushSummaryStats(dashboard: RushDashboard): RushSummaryStat[] {
  return [
    { key: "open", label: "Open", value: dashboard.open },
    {
      key: "needsFollowUp",
      label: "Need a follow-up",
      value: dashboard.needsFollowUp,
    },
    {
      key: "followUpsDue",
      label: "Follow-ups due",
      value: dashboard.followUpsDue,
    },
    { key: "bidsGiven", label: "Bids given", value: dashboard.bidsGiven },
    {
      key: "joined",
      label: RUSH_BID_STATE_WORDS.accepted,
      value: dashboard.joined,
    },
  ];
}
