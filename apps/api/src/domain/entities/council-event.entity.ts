import type { CouncilEventNeedKind } from '@repo/validation';

/** A row of `council_events` (#8909). */
export interface CouncilEvent {
  id: string;
  council_id: string;
  name: string;
  description: string | null;
  location: string | null;
  starts_at: string;
  ends_at: string;
  /** Null: every chapter in the council. Empty: its own people only. */
  chapter_ids: string[] | null;
  need_kind: CouncilEventNeedKind;
  need_value: number | null;
  need_roles: string[];
  /** Check-in is open while this is in the future. */
  check_in_until: string | null;
  check_in_opened_at: string | null;
  /** The slide link's key: never sent to someone who only scanned. */
  screen_key: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** What one chapter had to send, and sent (`council_event_counts`). */
export interface CouncilEventCount {
  event_id: string;
  chapter_id: string;
  needed: number;
  /** People, or roles filled when the event asks for roles. */
  here: number;
  people: number;
}

/** One line of the sign-in sheet (`council_event_sheet`). */
export interface CouncilEventPerson {
  id: string;
  chapter_id: string;
  /** Null for a name typed on the short form. */
  user_id: string | null;
  name: string;
  typed: boolean;
  /** The roles the event asks for that they fill. */
  roles: string[];
  checked_in_at: string;
}

/** An event as one of its chapters reads it (`chapter_council_events`). */
export interface ChapterCouncilEvent {
  id: string;
  council_id: string;
  council_name: string;
  council_branding: Record<string, unknown> | null;
  name: string;
  description: string | null;
  location: string | null;
  starts_at: string;
  ends_at: string;
  need_kind: CouncilEventNeedKind;
  need_value: number | null;
  need_roles: string[];
  check_in_until: string | null;
  check_in_opened_at: string | null;
  needed: number;
  here: number;
  people: number;
  /** How many the chapter picked, less those who can't make it. */
  going: number;
  my_pick: { cant: boolean; picked_by: string | null } | null;
  /** The roles it asks for that the reader fills. */
  my_roles: string[];
  /** The roles nobody in the chapter fills. */
  open_roles: string[];
  my_check_in_at: string | null;
}

/** Who in a chapter fills a role a council asks for (`council_role_holders`). */
export interface CouncilRoleHolder {
  label: string;
  user_id: string;
  /** Whether the chapter chose them, rather than their role's name matching. */
  chosen: boolean;
}

/** What `council_event_check_in` answers. */
export type CouncilCheckInResult =
  | { refused: 'gone' | 'closed' | 'chapter' }
  | {
      refused?: undefined;
      id: string;
      chapter_id: string;
      checked_in_at: string;
      already: boolean;
    };

export interface CouncilEventChapterRow {
  event_id: string;
  chapter_id: string;
  needed: number;
}

export interface CouncilEventCheckInRow {
  id: string;
  event_id: string;
  chapter_id: string;
  user_id: string | null;
  typed_name: string | null;
  roles: string[];
  checked_in_at: string;
}

/** Someone a chapter picked to go. The chapter's own, never the council's. */
export interface CouncilEventGoing {
  event_id: string;
  chapter_id: string;
  user_id: string;
  picked_by: string | null;
  cant: boolean;
  created_at: string;
}

export interface ChapterCouncilRoleRow {
  chapter_id: string;
  label: string;
  /** Chosen for an event (#8909); null when only roles are matched. */
  user_id: string | null;
  /** The chapter's roles that do the job (#8921). */
  role_ids: string[];
  /** It said it has nobody for the job. */
  none: boolean;
  set_by: string | null;
  updated_at: string;
}
