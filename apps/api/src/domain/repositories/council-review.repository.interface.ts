import type {
  CouncilReviewDecision,
  CouncilReviewStatus,
} from '@repo/validation';
import type {
  ClaimedCouncilReviewMail,
  CouncilReviewFacts,
  DecideCouncilReviewResult,
  OpenCouncilReviewResult,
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
    /** Null until the council is whole: saved right after it is made. */
    started_title: string | null;
    decided_at: string | null;
  } | null>;
  findFacts(councilId: string): Promise<CouncilReviewFacts | null>;
  /** What a live link is about, for someone who isn't in that council. */
  openLink(linkHash: string, actor: string): Promise<OpenCouncilReviewResult>;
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
   * council's alone, due or not, unless a try is already under way.
   */
  claimMail(
    limit: number,
    councilId?: string,
  ): Promise<ClaimedCouncilReviewMail[]>;
  /**
   * The email `status` owed went, or can't. Nothing changes when the review
   * has moved on since: the new status owes its own. `link` is the one the
   * email carried, which replaces the last email's.
   */
  settleMail(
    councilId: string,
    status: CouncilReviewStatus,
    nextDueAt: Date | null,
    link?: { hash: string; expiresAt: Date },
  ): Promise<void>;
}
