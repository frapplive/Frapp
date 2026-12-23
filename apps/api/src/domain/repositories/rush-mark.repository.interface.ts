import type {
  RushBidState,
  RushCandidateRow,
  RushCandidateTableRow,
} from '../entities/rush-candidate.entity';

export const RUSH_MARK_REPOSITORY = 'RUSH_MARK_REPOSITORY';

/** What one mark writes to its prospect, in one update. */
export type RushMarkWrite = Partial<
  Pick<
    RushCandidateTableRow,
    | 'bid_state'
    | 'bid_extended_at'
    | 'bid_extended_by'
    | 'bid_expires_at'
    | 'bid_answered_at'
    | 'bid_answered_by'
    | 'bid_answered_via'
    | 'stage'
    | 'closed_reason'
    | 'follow_up_on'
    | 'follow_up_note'
    | 'follow_up_user_id'
    | 'user_id'
  >
>;

export interface IRushMarkRepository {
  /**
   * Writes `mark` while the prospect's bid is still in the state `from`, with
   * `bid_status` alongside `bid_state` for shipped clients. A compare-and-set,
   * so of two people marking at once one gets null and nothing written.
   */
  mark(
    candidateId: string,
    chapterId: string,
    from: RushBidState,
    mark: RushMarkWrite,
  ): Promise<RushCandidateRow | null>;
  /**
   * Whether this PNM withdrew their interest in this chapter
   * (`pnm_interests.withdrawn_at`, set by the withdraw link).
   */
  hasWithdrawnInterest(pnmId: string, chapterId: string): Promise<boolean>;
}
