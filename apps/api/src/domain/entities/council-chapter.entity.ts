/**
 * A chapter's link to its school's council (`school-layer.md` § 2.4,
 * `20261124223705_school_layer_affiliations_and_pnms.sql`, #5974). Both
 * sides agree; only `set_council_chapter_status` writes one.
 */

export type CouncilChapterStatus =
  'proposed' | 'accepted' | 'declined' | 'suspended' | 'ended';

export type AffiliationSide = 'council' | 'chapter';

/** The link itself, as every read but the notices' sees it. */
export interface CouncilChapter {
  id: string;
  council_id: string;
  chapter_id: string;
  status: CouncilChapterStatus;
  proposed_by_side: AffiliationSide;
  proposed_by: string | null;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
  /** When the other side was asked: a held invite's is when it went out (#8916). */
  sent_at: string;
}

/** A row of `council_chapters`: the link, and the notice it still owes (#8916). */
export interface CouncilChapterRow extends CouncilChapter {
  /** When that notice goes next. Null owes nothing. */
  notice_due_at: string | null;
  /** How many times the side that has to answer was told while it waited. */
  notice_sent: number;
  notice_attempts: number;
  /** The one that is due is in their notifications already; only emails are owed. */
  notice_in_app: boolean;
  /**
   * When the link was last accepted: the chapter's people read nothing older in
   * the council's channels (#9340). Null unless accepted. A trigger sets it.
   */
  chat_since: string | null;
}

/** What `set_council_chapter_status` and `set_school_chapter_status` refuse with. */
export type AffiliationRefusal =
  | 'not_found'
  | 'wrong_kind'
  | 'no_shared_school'
  | 'exists'
  | 'invalid_transition';

/** `set_council_chapter_status`'s answer. */
export type CouncilChapterStatusResult =
  | { ok: true; link: CouncilChapter }
  | { ok: false; reason: AffiliationRefusal; link?: CouncilChapter };
