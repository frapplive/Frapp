/**
 * The chapter's vote on bids (#7674, `spec/behavior/rush.md` § Voting on
 * bids): what the API enforces and the clients check before they send. A vote
 * is counted in the database alone, so no rule for passing lives here.
 */

/** In the room, open until a time, or held outside the app and entered. */
export const RUSH_BID_VOTE_MODES = ["room", "until", "outside"] as const;
export type RushBidVoteMode = (typeof RUSH_BID_VOTE_MODES)[number];

/** The modes a vote can be started in. */
export const RUSH_BID_VOTE_START_MODES = ["room", "until"] as const;
export type RushBidVoteStartMode = (typeof RUSH_BID_VOTE_START_MODES)[number];

export const RUSH_BID_VOTE_ANSWERS = ["yes", "no", "abstain"] as const;
export type RushBidVoteAnswer = (typeof RUSH_BID_VOTE_ANSWERS)[number];

/** Who can see how each member voted, once a name is settled. */
export const RUSH_BID_VOTE_NAMES_SEEN_BY = [
  "nobody",
  "runner",
  "everyone",
] as const;
export type RushBidVoteNamesSeenBy =
  (typeof RUSH_BID_VOTE_NAMES_SEEN_BY)[number];

/** A closing time is this far ahead at least, and at most. */
export const RUSH_BID_VOTE_MIN_MINUTES = 5;
export const RUSH_BID_VOTE_MAX_DAYS = 14;

export const RUSH_BID_VOTE_ROLES_MAX = 25;
/** Results entered in one save for a vote held outside the app. */
export const RUSH_BID_VOTE_RESULTS_MAX = 100;

export const RUSH_BID_VOTE_QUORUM_MIN = 1;
export const RUSH_BID_VOTE_QUORUM_MAX = 100;
export const RUSH_BID_VOTE_QUORUM_DEFAULT = 50;
export const RUSH_BID_VOTE_PASS_MIN = 50;
export const RUSH_BID_VOTE_PASS_MAX = 100;
/** Two thirds; the database counts 67 as exactly 2 of 3. */
export const RUSH_BID_VOTE_PASS_DEFAULT = 67;

/**
 * How many of `eligible` members must vote for a name to have quorum: the
 * percentage rounded up, and never fewer than one. Whole numbers only.
 * `rush_bid_vote_freeze_name` (`20261223155246_bid_votes.sql`) has the same sum
 * for a running vote; change both together.
 */
export function rushBidVoteQuorum(eligible: number, percent: number): number {
  return Math.max(1, Math.floor((eligible * percent + 99) / 100));
}
