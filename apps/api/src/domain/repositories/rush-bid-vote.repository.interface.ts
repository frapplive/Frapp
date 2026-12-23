import type { RushBidVoteAnswer, RushBidVoteStartMode } from '@repo/validation';
import type {
  RushBidVote,
  RushBidVoteBallot,
  RushBidVoteName,
  RushBidVoteNameReading,
  RushBidVoteOutcome,
  RushBidVoteSettled,
  RunningRushBidVote,
} from '../entities/rush-bid-vote.entity';

export const RUSH_BID_VOTE_REPOSITORY = 'RUSH_BID_VOTE_REPOSITORY';

export type RushBidVoteStartOutcome = RushBidVoteOutcome<
  'bad_time' | 'already_running' | 'nobody_ready' | 'no_voters',
  { names: number; voter_ids: string[] }
>;
export type RushBidVoteRecordOutcome = RushBidVoteOutcome<
  'already_running' | 'not_ready'
>;
export type RushBidVoteCastOutcome =
  | { ok: true; voted: number; mode: RushBidVoteStartMode }
  | {
      ok: false;
      reason: 'not_found' | 'closed' | 'not_a_voter' | 'no_abstain';
    };
export type RushBidVoteOpenOutcome = RushBidVoteOutcome<
  | 'not_found'
  | 'ended'
  | 'wrong_mode'
  | 'prospect_closed'
  | 'another_open'
  | 'no_voters'
>;
export type RushBidVoteSkipOutcome = RushBidVoteOutcome<
  'not_found' | 'ended' | 'wrong_mode' | 'not_open'
>;
/** How many names this call settled and left short: 0 of what had closed already. */
export type RushBidVoteCloseOutcome = RushBidVoteOutcome<
  'not_found' | 'wrong_mode' | 'ended' | 'not_open' | 'too_few',
  { settled: number; short: number }
>;
export type RushBidVoteExtendOutcome = RushBidVoteOutcome<
  'not_found' | 'ended' | 'wrong_mode' | 'nothing_short'
>;
export type RushBidVoteEndOutcome = RushBidVoteOutcome<
  'not_found' | 'still_open'
>;

/**
 * The chapter's votes on bids (#7674). Every write is a database function
 * that locks what it changes, counts, and signals the change
 * (`20261223155246_bid_votes.sql`); nothing here writes a table directly.
 */
export interface IRushBidVoteRepository {
  start(
    chapterId: string,
    actorId: string,
    mode: RushBidVoteStartMode,
    closesAt: string | null,
  ): Promise<RushBidVoteStartOutcome>;
  /** An ended vote with the results of one held outside the app. */
  recordResults(
    chapterId: string,
    actorId: string,
    results: readonly { candidate_id: string; passed: boolean }[],
  ): Promise<RushBidVoteRecordOutcome>;
  /** Leaves or changes a ballot; answers how many have voted on the name. */
  cast(
    chapterId: string,
    nameId: string,
    userId: string,
    answer: RushBidVoteAnswer,
  ): Promise<RushBidVoteCastOutcome>;
  /** In the room: opens a waiting or skipped name, or votes again on one. */
  openName(chapterId: string, nameId: string): Promise<RushBidVoteOpenOutcome>;
  /** In the room: leaves the open name and opens the next waiting one. */
  skipName(chapterId: string, nameId: string): Promise<RushBidVoteSkipOutcome>;
  /** In the room: settles the open name. */
  closeName(
    chapterId: string,
    nameId: string,
  ): Promise<RushBidVoteCloseOutcome>;
  /** Closes every open name of a day vote before its time. */
  closeDay(chapterId: string, voteId: string): Promise<RushBidVoteCloseOutcome>;
  /** Keeps a day vote's short names open another day. */
  extend(chapterId: string, voteId: string): Promise<RushBidVoteExtendOutcome>;
  end(chapterId: string, voteId: string): Promise<RushBidVoteEndOutcome>;
  /**
   * Closes the votes whose time is up, in one chapter or, with null, in all
   * of them. Answers only those this call changed, so one caller of several
   * tells whoever started the vote.
   */
  settleDue(chapterId: string | null): Promise<RushBidVoteSettled[]>;

  /** The chapter's one running vote, or null. */
  findRunning(chapterId: string): Promise<RunningRushBidVote | null>;
  findVote(voteId: string, chapterId: string): Promise<RushBidVote | null>;
  findName(nameId: string, chapterId: string): Promise<RushBidVoteName | null>;
  /** A vote's names, in order. */
  listNames(voteId: string, chapterId: string): Promise<RushBidVoteName[]>;
  /** The same names as `userId` stands to them: turnout and their own answer. */
  listReadings(
    voteId: string,
    chapterId: string,
    userId: string,
  ): Promise<RushBidVoteNameReading[]>;
  /** Every name with a result in the chapter, oldest result first. */
  listSettledNames(chapterId: string): Promise<RushBidVoteName[]>;
  /**
   * Who answered what on one name. The caller has read the name in its own
   * chapter and checked that the reader may see this.
   */
  listBallots(
    nameId: string,
  ): Promise<Pick<RushBidVoteBallot, 'user_id' | 'answer'>[]>;
  /** The members who vote under the chapter's settings today. */
  listMemberIds(chapterId: string): Promise<string[]>;
}
