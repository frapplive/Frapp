import type { SchoolPiece } from '@repo/validation';

/** A row of `council_school_shares` as the council's own page lists it. */
export interface CouncilSchoolShare {
  id: string;
  council_id: string;
  email: string;
  pieces: SchoolPiece[];
  /** Who added it, or null once their account is gone. */
  shared_by: string | null;
  /** Whoever last read it, by name; null until someone has. */
  opened_by_name: string | null;
  opened_at: string | null;
  /** When the email telling the address goes next, or null once it went. */
  mail_due_at: string | null;
  created_at: string;
}

/** An email `claim_council_school_mail` handed out to send. */
export interface ClaimedCouncilSchoolMail {
  id: string;
  council_id: string;
  email: string;
  pieces: SchoolPiece[];
  attempts: number;
  council_name: string;
  shared_by: string | null;
}

/** The table's own columns, for the client's types. */
export interface CouncilSchoolShareRow {
  id: string;
  council_id: string;
  email: string;
  pieces: SchoolPiece[];
  created_by: string | null;
  opened_by: string | null;
  opened_at: string | null;
  mail_due_at: string | null;
  mail_attempts: number;
  created_at: string;
  updated_at: string;
}
