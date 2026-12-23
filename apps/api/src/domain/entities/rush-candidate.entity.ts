import type { RushBidState, RushClosedReason } from '@repo/validation';

/**
 * The two-value bid status shipped clients read (`rush.md` § Bids, "Shipped
 * phones"); {@link RushBidState} is the whole.
 */
export type RushBidStatus = 'none' | 'extended';

export type { RushBidState };

export interface RushCandidate {
  id: string;
  chapter_id: string;
  display_name: string;
  name_key: string;
  user_id: string | null;
  stage: string;
  /** Why the candidate is in a Closed stage; null in any other (#5924). */
  closed_reason: RushClosedReason | null;
  bid_status: RushBidStatus;
  /** Where the bid stands; `bid_status` is its shipped-client view. */
  bid_state: RushBidState;
  /**
   * The member who added the prospect by hand. Null only for a candidate a
   * PNM's own interest form created (`origin` `pnm`, #5977).
   */
  created_by: string | null;
  created_at: string;
}

/**
 * The columns the pipeline works a candidate with (#5934): its owner, its
 * last logged contact and its one open follow-up. Kept apart from
 * {@link RushCandidate} because the chat card and the candidate routes
 * spread a candidate into their responses, and none of this belongs on a
 * card in a channel. Only the pipeline reads them.
 */
export interface RushCandidateWork {
  owner_id: string | null;
  /** `YYYY-MM-DD`: the newest logged contact's day. */
  last_contact_on: string | null;
  last_contact_by: string | null;
  /** `YYYY-MM-DD`: the day the follow-up comes due. */
  follow_up_on: string | null;
  follow_up_note: string | null;
  follow_up_user_id: string | null;
  /** When the bid was marked given, and by whom. */
  bid_extended_at: string | null;
  bid_extended_by: string | null;
  /** When they were marked joined or said no, and by whom. */
  bid_answered_at: string | null;
  bid_answered_by: string | null;
  bid_answered_via: RushBidAnsweredVia | null;
}

/**
 * Columns the table still holds from when a bid was sent and answered in
 * Frapp. Nothing reads them, and only {@link bid_expires_at} is written: null
 * whenever a bid is marked given, so `expire_rush_bids` never matches it.
 */
export interface RushCandidateRetiredColumns {
  bid_expires_at: string | null;
  bid_acceptance_recorded_at: string | null;
  bid_acceptance_recorded_by: string | null;
  bid_rescind_reason: string | null;
  bid_invite_sent: boolean | null;
  bid_token_hash: string | null;
  bid_invite_id: string | null;
  pledge_class_id: string | null;
  bid_decline_note: string | null;
  bid_disowned_at: string | null;
}

/**
 * The school layer's columns (#5974, `school-layer.md` § 2.5): the PNM a
 * prospect is, and who made it. Kept off {@link RushCandidate} so the rush
 * DTOs' drift guards don't change the rush contract. The interest form
 * (#5977) creates `pnm` rows; the pipeline's candidate DTO documents
 * `origin`.
 */
export interface RushCandidatePnmLink {
  /** The school-level PNM this prospect is, or null for a hand-added one. */
  pnm_id: string | null;
  /** `manual` (a member added them) or `pnm` (their interest form); never changes. */
  origin: 'manual' | 'pnm';
  /**
   * When they last withdrew or had their information deleted. It outlasts a
   * member reopening them, and goes when they sign up again; triggers write it.
   */
  withdrew_at: string | null;
}

/**
 * How an answer got here: `member` marked it, or `pnm`, by joining Frapp with
 * an invite sent from their prospect. `system` is only on old rows.
 */
export type RushBidAnsweredVia = 'member' | 'pnm' | 'system';

/** A `rush_candidates` row as the pipeline works it. */
export type RushCandidateRow = RushCandidate & RushCandidateWork;

/** A whole `rush_candidates` row, as the table holds it (`database.types.ts`). */
export type RushCandidateTableRow = RushCandidateRow &
  RushCandidateRetiredColumns &
  RushCandidatePnmLink;

export interface RushCandidateVote {
  id: string;
  candidate_id: string;
  chapter_id: string;
  voter_id: string;
  created_at: string;
}

/**
 * Live card projection. `vote_count` and `viewer_has_voted` are the only
 * ballot fields the card may show — voter names stay off the wire.
 * `vote_count` is left out for a viewer without `rush:view_results` (#4084).
 */
export interface RushCandidateView extends RushCandidate {
  vote_count?: number;
  viewer_has_voted: boolean;
}
