import type { RushBidVote, RushBidVoteName } from "./rush-bid-vote";
import type {
  RushPipeline,
  RushPipelineCandidate,
  RushStage,
} from "./use-rush-pipeline";

/**
 * For specs only: the recruitment pipeline's rows, typed from the API's own
 * schemas so a contract change breaks every spec that builds one at compile
 * time. A `.ts` file, like `resources-fixtures.ts`, because the apps'
 * recruitment specs import it too (`@repo/hooks/rush-fixtures`); no product
 * code does.
 *
 * Each builder holds neutral defaults and takes overrides, so a spec keeps
 * its own (a prospect's name, its `created_at` for a time-zone run) by
 * passing them, and its wrapper stays a line or two.
 */

/** A stage, `id` the same as its `key` unless overridden. */
export function rushStageFixture(
  key: string,
  label: string,
  category: RushStage["category"] = "new",
  position = 0,
  over: Partial<RushStage> = {},
): RushStage {
  return {
    id: key,
    chapter_id: "c",
    key,
    label,
    category,
    position,
    hidden: false,
    created_at: "",
    updated_at: "",
    ...over,
  };
}

/** A stage's chapter and timestamps as the web specs stamp them. */
export const RUSH_STAGE_STAMP = {
  chapter_id: "c1",
  created_at: "2026-11-01T12:00:00Z",
  updated_at: "2026-11-01T12:00:00Z",
} satisfies Partial<RushStage>;

type RushBidFields = Pick<
  RushPipelineCandidate,
  | "bid_state"
  | "bid_extended_at"
  | "bid_extended_by_name"
  | "bid_expires_at"
  | "bid_acceptance_recorded_at"
  | "bid_acceptance_recorded_by_name"
  | "bid_confirm_emailed"
  | "bid_answered_at"
  | "bid_answered_by_name"
  | "bid_answered_via"
  | "bid_rescind_reason"
  | "bid_invite_sent"
>;

/** A prospect's bid fields with no bid out. */
export const RUSH_NO_BID: RushBidFields = {
  bid_state: "none",
  bid_extended_at: null,
  bid_extended_by_name: null,
  bid_expires_at: null,
  bid_acceptance_recorded_at: null,
  bid_acceptance_recorded_by_name: null,
  bid_confirm_emailed: false,
  bid_answered_at: null,
  bid_answered_by_name: null,
  bid_answered_via: null,
  bid_rescind_reason: null,
  bid_invite_sent: null,
};

/**
 * The results fields as a viewer with `rush:view_results` reads them before
 * anyone has rated. Not in `rushCandidateFixture`'s defaults: the
 * API leaves them out for a viewer without that permission (#4084), and the
 * rules read their absence.
 */
export const RUSH_NO_RESULTS = {
  rating_average: null,
  rating_count: 0,
} satisfies Pick<RushPipelineCandidate, "rating_average" | "rating_count">;

/** A prospect: open, new, nobody's, never contacted, no bid. */
export function rushCandidateFixture(
  over: Partial<RushPipelineCandidate> = {},
): RushPipelineCandidate {
  return {
    id: "p1",
    display_name: "Owen Bradley",
    user_id: null,
    stage: "new",
    closed_reason: null,
    bid_status: "none",
    created_by: "u",
    created_by_name: "Finn Gallagher",
    origin: "manual",
    created_at: "",
    tag_ids: [],
    viewer_rating: null,
    viewer_has_voted: false,
    owner_id: null,
    owner_name: null,
    last_contact_on: null,
    last_contact_by: null,
    last_contact_by_name: null,
    follow_up_on: null,
    follow_up_note: null,
    follow_up_user_id: null,
    follow_up_user_name: null,
    possible_duplicate_id: null,
    sign_up: null,
    withdrew: false,
    invite: null,
    bid_votes: [],
    ...RUSH_NO_BID,
    ...over,
  };
}

/** The pipeline read: no stages, tags or prospects, a week to go quiet. */
export function rushPipelineFixture(
  over: Partial<RushPipeline> = {},
): RushPipeline {
  return { stages: [], tags: [], candidates: [], stale_days: 7, ...over };
}

/** A name voting is open on, 50% of 47 for quorum, anonymous, unanswered. */
export function rushBidVoteNameFixture(
  over: Partial<RushBidVoteName> = {},
): RushBidVoteName {
  return {
    id: "n1",
    candidate_id: "p1",
    position: 1,
    round: 1,
    status: "open",
    display_name: "Owen Bradley",
    class_year: null,
    owner_id: null,
    owner_name: null,
    eligible: 47,
    quorum_needed: 24,
    pass_percent: 67,
    can_abstain: true,
    names_seen_by: "nobody",
    voted: 0,
    viewer_can_answer: true,
    viewer_answer: null,
    viewer_sees_names: false,
    result: null,
    closed_at: null,
    ...over,
  };
}

/** The fixture's name at another status: what the API sends differently. */
export const RUSH_BID_VOTE_NAME_AT = {
  waiting: {
    status: "waiting",
    eligible: null,
    quorum_needed: null,
    pass_percent: null,
    can_abstain: null,
    names_seen_by: null,
    viewer_can_answer: false,
  },
  closed: {
    status: "closed",
    result: "passed",
    closed_at: "2026-11-05T01:10:00Z",
    viewer_can_answer: false,
  },
  short: { status: "too_few", viewer_can_answer: false },
} satisfies Record<string, Partial<RushBidVoteName>>;

/** A vote in the room, running, with the names given, seen by a voter. */
export function rushBidVoteFixture(
  over: Partial<RushBidVote> = {},
): RushBidVote {
  return {
    id: "v1",
    mode: "room",
    status: "open",
    closes_at: null,
    started_at: "2026-11-05T01:00:00Z",
    viewer_runs: false,
    names: [rushBidVoteNameFixture()],
    ...over,
  };
}
