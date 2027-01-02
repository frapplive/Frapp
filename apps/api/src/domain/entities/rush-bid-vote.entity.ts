import type {
  RushBidVoteAnswer,
  RushBidVoteMode,
  RushBidVoteNamesSeenBy,
  RushBidVoteStartMode,
} from '@repo/validation';

export type RushBidVoteStatus = 'open' | 'ended';

/**
 * Where one name in a vote stands. `too_few` is a day vote's name that closed
 * short of quorum, and `ended` one that ended without a result.
 */
export type RushBidVoteNameStatus =
  'waiting' | 'open' | 'too_few' | 'closed' | 'skipped' | 'ended';

export type RushBidVoteResult = 'passed' | 'not_passed';

/** One sitting of the chapter's vote on bids (#7674). */
export interface RushBidVote {
  id: string;
  chapter_id: string;
  mode: RushBidVoteMode;
  status: RushBidVoteStatus;
  /** Set for `until` alone. */
  closes_at: string | null;
  started_by: string | null;
  started_at: string;
  ended_at: string | null;
}

/** A running vote: one whose results were entered had already ended. */
export type RunningRushBidVote = RushBidVote & { mode: RushBidVoteStartMode };

/**
 * A prospect in a vote. The rules are the chapter's as they stood when the
 * name opened, so they are null before that and on an entered result.
 */
export interface RushBidVoteName {
  id: string;
  vote_id: string;
  chapter_id: string;
  candidate_id: string;
  position: number;
  /** Goes up each time the chapter votes on the name again. */
  round: number;
  status: RushBidVoteNameStatus;
  opened_at: string | null;
  eligible: number | null;
  quorum_needed: number | null;
  pass_percent: number | null;
  can_abstain: boolean | null;
  names_seen_by: RushBidVoteNamesSeenBy | null;
  closed_at: string | null;
  /** Set exactly while `status` is `closed`, as `closed_at` is. */
  result: RushBidVoteResult | null;
  yes_count: number | null;
  no_count: number | null;
  abstain_count: number | null;
}

/** Someone who may vote on a name, as the list stood when it opened. */
export interface RushBidVoteVoter {
  name_id: string;
  user_id: string;
}

export interface RushBidVoteBallot {
  name_id: string;
  user_id: string;
  answer: RushBidVoteAnswer;
}

/** One person's reading of a name: turnout, their place on its list and their own answer. */
export interface RushBidVoteNameReading {
  name_id: string;
  voted: number;
  is_voter: boolean;
  answer: RushBidVoteAnswer | null;
}

/** What a vote function answers: what it did, or why it did nothing. */
export type RushBidVoteOutcome<Reason extends string, Done = unknown> =
  ({ ok: true; vote_id: string } & Done) | { ok: false; reason: Reason };

/** A vote whose time was up, and what closing it did to its names. */
export interface RushBidVoteSettled {
  vote_id: string;
  chapter_id: string;
  mode: RushBidVoteStartMode;
  started_by: string | null;
  settled: number;
  short: number;
}

/**
 * A settled name's result as one reader may see it. The counts are left out
 * for someone who may not see them, and on an entered result, which has none.
 */
export interface RushBidVoteResultView {
  result: RushBidVoteResult | null;
  closed_at: string | null;
  yes_count?: number;
  no_count?: number;
  abstain_count?: number;
  /** They may read who gave each answer. */
  viewer_sees_names: boolean;
  /** The rule the name was voted on under; null before it opens. */
  names_seen_by: RushBidVoteNamesSeenBy | null;
}

/** A settled result on the prospect it is about, for the pipeline. */
export interface RushCandidateBidVote extends RushBidVoteResultView {
  name_id: string;
}

export interface RushBidVoteNameView extends RushBidVoteResultView {
  id: string;
  candidate_id: string;
  round: number;
  status: RushBidVoteNameStatus;
  display_name: string;
  class_year: number | null;
  owner_id: string | null;
  owner_name: string | null;
  /** Left out, with the count, for a reader without `rush:view_results`. */
  rating_average?: number | null;
  rating_count?: number;
  eligible: number | null;
  quorum_needed: number | null;
  pass_percent: number | null;
  can_abstain: boolean | null;
  voted: number;
  viewer_can_answer: boolean;
  viewer_answer: RushBidVoteAnswer | null;
}

export interface RushBidVoteView {
  id: string;
  mode: RushBidVoteMode;
  status: RushBidVoteStatus;
  closes_at: string | null;
  started_at: string;
  /** They may run votes. */
  viewer_runs: boolean;
  /** In the vote's order. */
  names: RushBidVoteNameView[];
}

/** A vote after a close, with what that close did to its names. */
export interface ClosedRushBidVoteView extends RushBidVoteView {
  settled_count: number;
  short_count: number;
}

export interface RushBidVotePerson {
  user_id: string;
  display_name: string;
}

/** Who gave each answer on a settled name, by name. */
export interface RushBidVoteAnswers extends Record<
  RushBidVoteAnswer,
  RushBidVotePerson[]
> {
  /** The vote the name was in, for a reader who may open it; else null. */
  vote_id: string | null;
}

/** A running vote with names a member can still answer. */
export interface RushBidVoteWaiting {
  vote_id: string;
  mode: RushBidVoteStartMode;
  closes_at: string | null;
  /** How many names are open that they haven't answered: one at least. */
  left: number;
}
