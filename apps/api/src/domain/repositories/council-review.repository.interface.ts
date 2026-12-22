import type {
  CouncilReviewDecision,
  CouncilReviewStatus,
} from '@repo/validation';
import type {
  ClaimedCouncilReviewMail,
  CouncilReviewFacts,
  DecideCouncilReviewResult,
} from '../entities/council-review.entity';

export const COUNCIL_REVIEW_REPOSITORY = 'COUNCIL_REVIEW_REPOSITORY';

/** The Frapp team's check of each council (`council_reviews`, #8756). */
export interface ICouncilReviewRepository {
  /** What the person who started the council said of it. */
  saveStart(
    councilId: string,
    start: { started_title: string; reference: string | null },
  ): Promise<void>;
  /** One council's review, for its own members. */
  find(councilId: string): Promise<{
    status: CouncilReviewStatus;
    started_by: string | null;
    decided_at: string | null;
  } | null>;
  findFacts(councilId: string): Promise<CouncilReviewFacts | null>;
  /** The council a live link names, or null once it's replaced or expired. */
  findCouncilByLink(linkHash: string): Promise<string | null>;
  decide(
    linkHash: string,
    actor: string,
    decision: CouncilReviewDecision,
  ): Promise<DecideCouncilReviewResult>;
  /**
   * The council's answer to Ask for more, which puts it back in front of the
   * team. False when it wasn't asked.
   */
  answer(councilId: string, proof: string): Promise<boolean>;

  /**
   * Claims the emails that are due, one try each; with `councilId`, that
   * council's alone, due or not.
   */
  claimMail(
    limit: number,
    councilId?: string,
  ): Promise<ClaimedCouncilReviewMail[]>;
  /** The link the next Review email carries. An older one stops working. */
  setLink(councilId: string, linkHash: string, expiresAt: Date): Promise<void>;
  /**
   * The email `status` owed went, or can't. Nothing changes when the review
   * has moved on since: the new status owes its own.
   */
  settleMail(
    councilId: string,
    status: CouncilReviewStatus,
    nextDueAt: Date | null,
  ): Promise<void>;
}
