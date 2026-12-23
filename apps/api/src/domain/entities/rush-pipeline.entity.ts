import type {
  RushBidVoteNamesSeenBy,
  RushClosedReason,
  RushContactKind,
  RushStageCategory,
} from '@repo/validation';
import type {
  RushBidAnsweredVia,
  RushBidState,
  RushBidStatus,
  RushVoteRetiredFields,
} from './rush-candidate.entity';
import type { RushCandidateBidVote } from './rush-bid-vote.entity';

/** A chapter's own stage, in one of the six fixed categories (#5924). */
export interface RushStage {
  id: string;
  chapter_id: string;
  /** What `rush_candidates.stage` holds. Never changes once made. */
  key: string;
  label: string;
  category: RushStageCategory;
  position: number;
  hidden: boolean;
  created_at: string;
  updated_at: string;
}

export interface RushTag {
  id: string;
  chapter_id: string;
  label: string;
  created_at: string;
}

export interface RushCandidateTag {
  candidate_id: string;
  tag_id: string;
  chapter_id: string;
  created_at: string;
}

export interface RushCandidateNote {
  id: string;
  candidate_id: string;
  chapter_id: string;
  author_id: string;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface RushCandidateRating {
  candidate_id: string;
  chapter_id: string;
  rater_id: string;
  rating: number;
  created_at: string;
  updated_at: string;
}

/** A contact a member logged with a candidate (#5934). */
export interface RushCandidateContact {
  id: string;
  candidate_id: string;
  chapter_id: string;
  logged_by: string;
  kind: RushContactKind;
  /** `YYYY-MM-DD`: the day of the contact, which the member picks. */
  contacted_on: string;
  note: string | null;
  created_at: string;
}

/** A contact as a reader sees it, with who logged it by current name. */
export interface RushContactView {
  id: string;
  candidate_id: string;
  logged_by: string;
  logged_by_name: string;
  kind: RushContactKind;
  contacted_on: string;
  /**
   * Left out for a reader without `rush:read_notes`, and on a candidate
   * linked to the reader, as notes are.
   */
  note?: string | null;
  created_at: string;
}

/** `rush_settings`: one row per chapter, written on its first save. */
export interface RushSettingsRow {
  chapter_id: string;
  stale_days: number;
  /** The role picked for someone invited from their prospect; null means the default. */
  new_member_role_id: string | null;
  /** The recruitment contacts role (#6293; a Group until then, #5973). */
  contacts_role_id: string | null;
  /** Where an interest-form submission's card is posted; null posts none. */
  card_channel_id: string | null;
  /**
   * When `rush:manage` holders were told the card channel stopped being
   * private enough (#5985), so they're told once; cleared by a new pick.
   */
  card_channel_warned_at: string | null;
  /** Who votes on bids (#7674); null is the Actives role. */
  vote_role_ids: string[] | null;
  vote_quorum_percent: number;
  vote_pass_percent: number;
  vote_can_abstain: boolean;
  vote_names_seen_by: RushBidVoteNamesSeenBy;
  /** Nothing reads these; the table still holds what was saved. */
  bid_expiry_days: number;
  new_member_class_id: string | null;
  bid_night_screen: boolean;
  updated_at: string;
}

/** The chapter's rules for a vote on bids (#7674), defaults filled in. */
export interface RushBidVoteRules {
  /**
   * The roles that vote: the ones picked, or the Actives role. Empty only in
   * a chapter with no Actives role.
   */
  vote_role_ids: string[];
  /** How much of the list must vote, in percent. */
  vote_quorum_percent: number;
  /** How much of the yes and no votes must be yes, in percent. */
  vote_pass_percent: number;
  vote_can_abstain: boolean;
  /** Who can see how each member voted, once a name is settled. */
  vote_names_seen_by: RushBidVoteNamesSeenBy;
}

/** What a settings save changes; a field left out keeps its value. */
export interface RushSettingsPatch extends Partial<RushBidVoteRules> {
  stale_days?: number;
  new_member_role_id?: string | null;
  contacts_role_id?: string | null;
  card_channel_id?: string | null;
}

/** A member holding the contacts role who can't open recruitment. */
export interface RushSettingsSkippedMember {
  user_id: string;
  display_name: string;
}

/** A chapter's recruitment settings, defaults filled in. */
export interface RushSettings extends RushBidVoteRules {
  /** The members holding any of `vote_role_ids`, each once. */
  vote_member_count: number;
  stale_days: number;
  /** Always 7: phones on 0.15 to 0.20 require it. Bids don't expire. */
  bid_expiry_days: 7;
  /** The role picked on the settings page, or null for the default. */
  new_member_role_id: string | null;
  /**
   * The default: the first role in the chapter's New members tier, or null
   * when it has no such tier or the tier holds no role.
   */
  default_new_member_role_id: string | null;
  /**
   * Retired with manual groups (#6293), kept for phone builds already in
   * stores, which read it: always null.
   */
  contacts_group_id: null;
  /** Retired with `contacts_group_id`: always empty. */
  contacts_group_skipped: RushSettingsSkippedMember[];
  /** The recruitment contacts role, or null for none. */
  contacts_role_id: string | null;
  /**
   * Members holding the contacts role who lack `rush:view`, and so are
   * skipped when the role is told. Empty with no role.
   */
  contacts_role_skipped: RushSettingsSkippedMember[];
  card_channel_id: string | null;
}

/** What the pipeline reads of one interest-form submission (#5985). */
export interface RushFormSubmission {
  candidate_id: string;
  /** The hand-added prospect of the same name it offers, until answered. */
  link_candidate_id: string | null;
  class_year: number | null;
  referrer_user_id: string | null;
  referrer_text: string | null;
  created_at: string;
}

/** A prospect's sign-up on the interest form, as the pipeline shows it. */
export interface RushSignUp {
  /** When they first signed up; a later submission doesn't move it. */
  at: string;
  /** From the newest submission, as with the referrer. */
  class_year: number | null;
  /** The member the form matched, else the name as they typed it. */
  referrer_name: string | null;
}

/**
 * What phones on 0.15 to 0.20 require of a bid and nothing fills any more
 * (`RETIRED_BID_FIELDS`).
 */
export interface RushBidRetiredFields {
  bid_expires_at: null;
  bid_acceptance_recorded_at: null;
  bid_acceptance_recorded_by_name: null;
  bid_confirm_emailed: false;
  bid_rescind_reason: null;
  bid_invite_sent: null;
}

/**
 * Where a prospect's bid stands, with names in place of ids. Only what the
 * state means is filled in: `none` has no dates or names, and `extended` has
 * no answer.
 */
export interface RushBidView extends RushBidRetiredFields {
  id: string;
  bid_state: RushBidState;
  bid_extended_at: string | null;
  bid_extended_by_name: string | null;
  bid_answered_at: string | null;
  bid_answered_by_name: string | null;
  bid_answered_via: RushBidAnsweredVia | null;
}

/**
 * One candidate as the pipeline shows it. Rating averages are left out for a
 * viewer without `rush:view_results`.
 */
export interface RushPipelineCandidate
  extends RushBidView, RushVoteRetiredFields {
  display_name: string;
  user_id: string | null;
  stage: string;
  closed_reason: RushClosedReason | null;
  bid_status: RushBidStatus;
  /** Null for a candidate the PNM's own interest form created. */
  created_by: string | null;
  /** The adder's current name; null when `created_by` is. */
  created_by_name: string | null;
  /** `manual` (a member added them) or `pnm` (their interest form, #5977). */
  origin: 'manual' | 'pnm';
  created_at: string;
  tag_ids: string[];
  rating_average?: number | null;
  rating_count?: number;
  viewer_rating: number | null;
  /** The member who is the candidate's main point of contact (#5934). */
  owner_id: string | null;
  owner_name: string | null;
  /** `YYYY-MM-DD` of the newest logged contact, and who logged it. */
  last_contact_on: string | null;
  last_contact_by: string | null;
  last_contact_by_name: string | null;
  /** The one open follow-up: its day, what to do, and who it's for. */
  follow_up_on: string | null;
  follow_up_note: string | null;
  follow_up_user_id: string | null;
  follow_up_user_name: string | null;
  /**
   * The other prospect of the same name while a member hasn't said whether
   * the two are one person (#5985): the hand-added one's on the one a
   * sign-up form created, and that one's, the newest, on the hand-added one.
   */
  possible_duplicate_id: string | null;
  /**
   * Their sign-up on the interest form (#5985), one merged into a hand-added
   * prospect too. Null for one who never signed up, or withdrew everything.
   */
  sign_up: RushSignUp | null;
  /**
   * They withdrew or had their information deleted, and haven't signed up
   * again, whoever reopened them since: no invite goes out from here.
   */
  withdrew: boolean;
  /** The newest invite sent from this prospect and not turned off, or null. */
  invite: RushProspectInvite | null;
  /**
   * What the chapter's votes on them decided (#7674), oldest first. Empty on
   * the reader's own record.
   */
  bid_votes: RushCandidateBidVote[];
}

/** An invite to Frapp as the prospect it was sent from shows it. */
export interface RushProspectInvite {
  sent_at: string;
  sent_by_name: string;
  /** Not used yet, and still in date. */
  pending: boolean;
}

/** The columns of `invites` a {@link RushProspectInvite} is read from. */
export interface RushProspectInviteRow {
  rush_candidate_id: string;
  created_by: string;
  created_at: string;
  used_at: string | null;
  expires_at: string;
}

export interface RushPipeline {
  stages: RushStage[];
  tags: RushTag[];
  candidates: RushPipelineCandidate[];
  /** Days without a logged contact before an open prospect is stale. */
  stale_days: number;
}

/** A note as a reader sees it, with its author's current name. */
export interface RushNoteView {
  id: string;
  candidate_id: string;
  author_id: string;
  author_name: string;
  body: string;
  created_at: string;
  updated_at: string;
}
