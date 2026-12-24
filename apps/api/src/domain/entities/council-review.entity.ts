import type { CouncilReviewStatus, CouncilType } from '@repo/validation';

/** A council's row in `council_reviews` (#8756). */
export interface CouncilReview {
  council_id: string;
  status: CouncilReviewStatus;
  started_by: string | null;
  started_title: string | null;
  reference: string | null;
  proof: string | null;
  link_hash: string | null;
  link_expires_at: string | null;
  decided_by: string | null;
  decided_at: string | null;
  /** When the email this status owes goes next; null: nothing owed. */
  mail_due_at: string | null;
  mail_attempts: number;
  created_at: string;
}

/**
 * What the Frapp team is told about a council it checks (#8756), as
 * `council_review_facts` reads it: the Review email and the page it opens
 * say the same thing from it.
 */
export interface CouncilReviewFacts {
  council_id: string;
  council_name: string;
  council_type: CouncilType;
  school_name: string;
  status: CouncilReviewStatus;
  started_at: string;
  started_by_name: string | null;
  /** The school address they proved; null once they left or were deleted. */
  started_by_email: string | null;
  /** The domain approving adds for a school that has none; else null (#8915). */
  adds_domain: string | null;
  started_title: string | null;
  /** The council's website or Instagram, as typed. */
  reference: string | null;
  /** What they sent after the team asked for more, as typed. */
  proof: string | null;
  decided_at: string | null;
  decided_by_name: string | null;
  chapters_on_frapp: number;
  /** Chapters it invited, which hear of it only once it is approved. */
  invites_waiting: number;
  other_councils: { name: string; approved: boolean }[];
}

/** A review whose email is claimed for one try. */
export interface ClaimedCouncilReviewMail extends CouncilReviewFacts {
  /** Tries so far, this one included. */
  attempts: number;
}

export type OpenCouncilReviewResult =
  | { ok: true; review: CouncilReviewFacts }
  | { ok: false; reason: 'not_found' | 'own_council' };

export type DecideCouncilReviewResult =
  | { ok: true; council_id: string }
  | {
      ok: false;
      reason:
        | 'not_found'
        | 'own_council'
        | 'already_approved'
        | 'already_asked'
        | 'no_school_email';
    };
