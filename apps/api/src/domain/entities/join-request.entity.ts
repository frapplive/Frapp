import type { CouncilStanding, CouncilType } from '@repo/validation';

export type JoinRequestStatus = 'open' | 'accepted' | 'dismissed';

/** A person asking to join a council that's already on Frapp (#8757). */
export interface JoinRequest {
  id: string;
  chapter_id: string;
  user_id: string;
  status: JoinRequestStatus;
  asked_at: string;
  decided_by: string | null;
  decided_at: string | null;
}

/** One of a school's councils, as someone verified there sees it. */
export interface SchoolCouncil {
  id: string;
  name: string;
  council_type: CouncilType;
  started_by_name: string | null;
  standing: CouncilStanding;
}

/** An ask as the council's officers see it, with where its invite goes. */
export interface OpenJoinRequest {
  id: string;
  name: string | null;
  school_email: string | null;
  /** Their Frapp account's address, for one who proved none. Never shown. */
  account_email: string;
  asked_at: string;
}
