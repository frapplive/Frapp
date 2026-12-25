/**
 * A council's invite to a chapter that isn't on Frapp yet
 * (`20261224180051_council_chapter_invites.sql`, #9071): the directory's row
 * for it, and the address the invite goes to. It is there until the chapter
 * joins or says no, or the council cancels it.
 */
export interface CouncilChapterInvite {
  id: string;
  council_id: string;
  directory_id: string;
  /** Null once the account with that address is deleted. */
  email: string | null;
  invited_by: string | null;
  created_at: string;
  /** When it first went out. Null while the council waits for approval. */
  sent_at: string | null;
}

/** A row of `council_chapter_invites`: the invite, and the email it still owes. */
export interface CouncilChapterInviteRow extends CouncilChapterInvite {
  notice_due_at: string | null;
  notice_sent: number;
  notice_attempts: number;
}

/** A row of `council_invite_picks`: who ticked it on the council's form. */
export interface CouncilInvitePick {
  invite_id: string;
  pnm_id: string;
  term: string;
  created_at: string;
}
