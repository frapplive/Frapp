import type { RushBountyClaimStatus } from '@repo/validation';

export type { RushBountyClaimStatus };

/**
 * The recruitment bounty board (#9507, `spec/behavior/rush.md` § Bounties):
 * work a chapter posts for rush points, members' claims on it, and the rush
 * points ledger, kept apart from `point_transactions`.
 */

/** A claim that still holds its member's one place on the bounty. */
export const OPEN_RUSH_BOUNTY_CLAIM_STATUSES: readonly RushBountyClaimStatus[] =
  ['working', 'turned_in', 'sent_back'];

/** The chapter's bounty season. Rush points and the board count within it. */
export interface RushBountySeason {
  id: string;
  chapter_id: string;
  started_at: string;
  started_by: string | null;
  ended_at: string | null;
}

export interface RushBounty {
  id: string;
  chapter_id: string;
  season_id: string;
  title: string;
  details: string | null;
  points: number;
  /** Times one member can be paid for it; null is every time. */
  per_member: number | null;
  /** Members who can have it at once, counting those paid; null is no limit. */
  seats: number | null;
  needs_prospect: boolean;
  /** `YYYY-MM-DD`: the last day it can be turned in. */
  ends_on: string | null;
  posted_by: string;
  created_at: string;
  updated_at: string;
  /** Taken down early. */
  ended_at: string | null;
}

export interface RushBountyClaim {
  id: string;
  chapter_id: string;
  bounty_id: string;
  member_id: string;
  status: RushBountyClaimStatus;
  proof_note: string | null;
  candidate_id: string | null;
  turned_in_at: string | null;
  sent_back_reason: string | null;
  sent_back_at: string | null;
  decided_by: string | null;
  confirmed_at: string | null;
  /** What it was worth when last turned in: what a confirm pays. */
  points_due: number | null;
  points_paid: number | null;
  created_at: string;
  updated_at: string;
}

/** One row of the rush points ledger. Never changed; a correction is a new row. */
export interface RushPointEntry {
  id: string;
  chapter_id: string;
  season_id: string;
  member_id: string;
  amount: number;
  kind: 'bounty';
  claim_id: string | null;
  entered_by: string | null;
  created_at: string;
}
