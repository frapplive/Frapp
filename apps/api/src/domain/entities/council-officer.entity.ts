import type { CouncilJobState } from '@repo/validation';

/** One of a chapter's roles that does a job, or how a job no role does stands (`council_job_roles`). */
export interface CouncilJobRole {
  chapter_id: string;
  label: string;
  role_id: string | null;
  state: CouncilJobState;
}

/** Who does one job in one of a council's chapters (`council_officers`). */
export interface CouncilOfficerRow {
  chapter_id: string;
  job: string;
  state: CouncilJobState;
  people: {
    user_id: string;
    /** The chapter's own names for the roles that make them one. */
    title: string;
    email_off: boolean;
  }[];
}

/** A chapter's answers, and the roles it can answer with (`chapter_council_matches`). */
export interface ChapterCouncilMatches {
  jobs: { job: string; state: CouncilJobState; role_ids: string[] }[];
  roles: { id: string; name: string; people: string[] }[];
}

/** Someone who keeps their email from their chapter's council. */
export interface ChapterCouncilEmailOffRow {
  chapter_id: string;
  user_id: string;
  created_at: string;
}
