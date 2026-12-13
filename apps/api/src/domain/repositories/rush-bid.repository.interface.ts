import type {
  RushBidAnsweredVia,
  RushBidState,
  RushCandidateRow,
  RushCandidateTableRow,
} from '../entities/rush-candidate.entity';

export const RUSH_BID_REPOSITORY = 'RUSH_BID_REPOSITORY';

/** A recorded acceptance's pending confirmation (`rush_bid_confirmations`). */
export interface RushBidConfirmation {
  candidate_id: string;
  chapter_id: string;
  /** The PNM's address. Never returned to a member. */
  email: string | null;
  token_hash: string | null;
  /** When the one-tap email went out; null while unsent or failed. */
  emailed_at: string | null;
  created_at: string;
}

/**
 * One bid transition: which states it starts from and what it writes. A
 * compare-and-set, so two members acting at once can't both win; `null` when
 * the bid wasn't in a `from` state (or its expiry had passed, where `open`).
 */
export interface RushBidTransition {
  from: readonly RushBidState[];
  /** Only while the bid hasn't expired, by `now`. */
  open?: boolean;
  /** Only with (`true`) or without (`false`) a recorded acceptance. */
  recorded?: boolean;
  now: string;
  set: {
    bid_state?: RushBidState;
    bid_extended_at?: string | null;
    bid_extended_by?: string | null;
    bid_expires_at?: string | null;
    bid_acceptance_recorded_at?: string | null;
    bid_acceptance_recorded_by?: string | null;
    bid_answered_at?: string | null;
    bid_answered_by?: string | null;
    bid_answered_via?: RushBidAnsweredVia | null;
    bid_rescind_reason?: string | null;
    bid_invite_sent?: boolean | null;
    bid_token_hash?: string | null;
    bid_invite_id?: string | null;
    pledge_class_id?: string | null;
    bid_decline_note?: string | null;
    bid_disowned_at?: string | null;
  };
}

/**
 * The PNM a bid went to (`pnms`), as the bid page needs them (#6561): their
 * names and their school address, which is the rush email only once verified.
 */
export interface BidPnm {
  id: string;
  first_name: string;
  last_name: string;
  preferred_name: string | null;
  school_email: string;
  email_verified_at: string | null;
}

/** How a class's bids stand (#6561): counts only, never names. */
export interface ClassBidCounts {
  /** Accepted. */
  yes: number;
  /** Extended and not past their day. */
  out: number;
  /** Expired, or extended past their day before the sweep caught it. */
  expired: number;
}

/** The bid columns of `rush_candidates` and the pending confirmations (#5973). */
export interface IRushBidRepository {
  /**
   * Applies `transition` to the candidate, writing `bid_status` alongside
   * `bid_state` for shipped clients. The row after, or null when it lost.
   */
  transition(
    candidateId: string,
    chapterId: string,
    transition: RushBidTransition,
  ): Promise<RushCandidateRow | null>;
  /** Replaces the candidate's pending confirmation. */
  saveConfirmation(row: {
    candidateId: string;
    chapterId: string;
    email: string | null;
    tokenHash: string | null;
  }): Promise<void>;
  findConfirmation(
    candidateId: string,
    chapterId: string,
  ): Promise<RushBidConfirmation | null>;
  findConfirmationByTokenHash(
    tokenHash: string,
  ): Promise<RushBidConfirmation | null>;
  deleteConfirmation(candidateId: string, chapterId: string): Promise<void>;
  /** Marks the confirmation's email sent, so the panel can say it was. */
  markConfirmationEmailed(
    candidateId: string,
    chapterId: string,
    at: string,
  ): Promise<void>;
  /**
   * Records an accepted bid's seat (#6561): its invite, and `bid_invite_sent`
   * true when there is one, false when none could be made. With `previous`,
   * only while the bid's seat is still that one (null: none yet), so two
   * tries at once can't both claim a seat. The row after, or null when it
   * lost.
   */
  setSeat(
    candidateId: string,
    chapterId: string,
    inviteId: string | null,
    previous?: string | null,
  ): Promise<RushCandidateRow | null>;
  /**
   * The bid a link's token opens (#6561), by its hash. Not chapter-keyed:
   * the token is the prospect's credential and carries no chapter until it
   * resolves one.
   */
  findByBidTokenHash(tokenHash: string): Promise<RushCandidateTableRow | null>;
  /**
   * Every chapter's bids to one prospect (#6561): candidates of these PNMs or
   * linked to this account. Not chapter-keyed: the caller proved the address
   * (`GET /v1/bids/mine`), and these are their own bids.
   */
  findForRecipient(
    pnmIds: readonly string[],
    userId: string,
  ): Promise<RushCandidateTableRow[]>;
  /** The candidate whose seat is this invite, or null (#6561). */
  findBySeatInvite(inviteId: string): Promise<RushCandidateTableRow | null>;
  /** One class's bids, counted (#6561); a null class counts the classless. */
  countClassBids(
    chapterId: string,
    classId: string | null,
    now: string,
  ): Promise<ClassBidCounts>;
  /** These PNMs, by id (#6561). */
  findPnms(ids: readonly string[]): Promise<BidPnm[]>;
  /** The live PNMs whose school address is this one and is verified (#6561). */
  findVerifiedPnmIdsByEmail(email: string): Promise<string[]>;
  /**
   * Whether this PNM withdrew their interest in this chapter
   * (`pnm_interests.withdrawn_at`, set by the withdraw link): no bid link is
   * emailed to them then (#6561).
   */
  hasWithdrawnInterest(pnmId: string, chapterId: string): Promise<boolean>;
  /** The chapter's candidates whose confirmation email went out. */
  candidatesWithConfirmationEmail(chapterId: string): Promise<Set<string>>;
}
