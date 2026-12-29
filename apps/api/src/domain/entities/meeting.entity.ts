import type { MeetingStatus, MeetingType } from '@repo/validation';

/**
 * A meeting's minutes (`meetings`, #4312; `spec/behavior/meetings.md`). One
 * row per event at most. Posted minutes are read by the members the event
 * invites; a draft by its author and `meetings:edit` holders.
 */
export interface Meeting {
  id: string;
  chapter_id: string;
  /** `null` once the event is deleted; the minutes stay. */
  event_id: string | null;
  /** The event's name and start, copied on every save. */
  event_name: string;
  event_start_time: string;
  meeting_type: MeetingType;
  other_label: string | null;
  status: MeetingStatus;
  /**
   * The minutes, stored loosely: read through `readMeetingContent` from
   * `@repo/validation`, never trusted as typed.
   */
  content: Record<string, unknown>;
  created_by: string | null;
  updated_by: string | null;
  posted_by: string | null;
  posted_at: string | null;
  created_at: string;
  updated_at: string;
  /**
   * The recording's transcript as members and Frapp Intelligence read it
   * (#5410), with a count where it named who owes the chapter money (#9375).
   * Null for minutes with no recording; blank until `ReadersTranscriptService`
   * has written it, about a minute after posting.
   */
  transcript: string | null;
  /**
   * The transcript word for word, copied on when the minutes are posted. It
   * says who owes the chapter money, so only officers who can edit the
   * minutes are shown it. Null while a draft (it is then on the
   * `meeting_recordings` row). Optional so the rows fixtures build still
   * type-check.
   */
  whole_transcript?: string | null;
  /** When `transcript` was last asked for. */
  transcript_tried_at?: string | null;
  /**
   * Readers these minutes add past the lists of the folder they are filed in
   * (#7890), set from the draft's Readers picker and copied onto their
   * Documents row (`also_seen_by`) when they are filed. Null adds nobody.
   */
  readers_added: string[] | null;
  /**
   * When these minutes were linked to a meeting after they were started
   * (#8302), until they are posted or the link is undone. Optional so the
   * rows older code and fixtures build still type-check.
   */
  event_linked_at?: string | null;
  /** What linking wrote over, for Undo; set and cleared with `event_linked_at`. */
  event_link_undo?: MinutesLinkUndo | null;
}

/** A `type`, not an interface, so it is assignable to the column's JSON. */
export type MinutesLinkUndo = {
  event_name: string;
  event_start_time: string;
  /** Null when linking left the type alone. */
  meeting_type: MeetingType | null;
  /** Linking added the event to the calendar, so undoing takes it off. */
  made_event: boolean;
  linked_by: string;
};

/**
 * How long a link can be undone. The apps show Undo for a few seconds (the
 * web's undo key for a minute); this leaves room for a slow connection. What
 * linking tells other people waits this long, so nobody hears about a link
 * that is taken back.
 */
export const MINUTES_LINK_UNDO_MS = 2 * 60_000;

/**
 * How long deleted minutes can be brought back, longer than either app shows
 * the Undo. Their stored files wait this long to go.
 */
export const MINUTES_DELETE_UNDO_MS = 2 * 60_000;

/**
 * Deleted minutes held for Undo (`deleted_minutes`). `held` is what the
 * database put aside, for it alone to read back; null once Undo has passed.
 */
export type DeletedMinutes = {
  meeting_id: string;
  chapter_id: string;
  deleted_by: string | null;
  deleted_at: string;
  held: Record<string, unknown>[] | null;
};

/**
 * How Undo ended: `gone` when they aren't this member's to bring back or it
 * is too late, `event_taken` when their meeting has new minutes.
 */
export type RestoreMinutesOutcome = 'restored' | 'gone' | 'event_taken';

/**
 * Minutes read without either transcript, which can run to a few hundred
 * kilobytes: for a read that shows or reasons over the minutes themselves and
 * never the recording (#5549).
 */
export type MeetingWithoutTranscript = Omit<
  Meeting,
  'transcript' | 'whole_transcript' | 'transcript_tried_at'
>;

/** Posted minutes whose transcript is still to be made for their readers. */
export type ReadersTranscriptDue = Pick<
  Meeting,
  'id' | 'chapter_id' | 'posted_at' | 'posted_by' | 'updated_by' | 'created_by'
>;

/**
 * Minutes as a list or Documents row reads them (#5949): every column but the
 * transcript, and whether there is one.
 */
export type MeetingSummary = MeetingWithoutTranscript & {
  has_transcript: boolean;
};

/** A chapter's minutes template (`meeting_templates`). */
export interface MeetingTemplate {
  chapter_id: string;
  /** Section keys, read through `normalizeMeetingSections`. */
  sections: string[];
  updated_by: string | null;
  updated_at: string;
}

export const MEETING_DRAFT_ROW_STATUSES = [
  'drafting',
  'ready',
  'applied',
  'failed',
] as const;
export type MeetingDraftRowStatus = (typeof MEETING_DRAFT_ROW_STATUSES)[number];

/**
 * One meeting's draft-from-notes request (`meeting_drafts`, #4312): the
 * officer's notes, where the AI run stands, and what it wrote. At most one
 * per meeting; asking again replaces it.
 *
 * This is the only place the notes are kept, and they are kept only while
 * the minutes are a draft: the row is deleted when the minutes are posted or
 * deleted, when the officer clears their notes, when the officer deletes
 * their account, and 30 days after the request whatever else happened
 * (`spec/behavior/meetings.md` § Drafting from notes).
 */
export interface MeetingDraft {
  meeting_id: string;
  chapter_id: string;
  /**
   * A fresh id per request. The AI run carries it, so a run that finishes
   * after the officer asked again writes nothing.
   */
  request_id: string;
  /** The `ai_runs` row doing the work; null until it is queued. */
  run_id: string | null;
  requested_by: string | null;
  /** The officer's notes, as typed. Never logged. */
  notes: string;
  /** The meeting's calendar day where the officer is, `YYYY-MM-DD`. */
  meeting_date: string;
  /**
   * The minutes' `updated_at` when the draft was asked for. The draft is put
   * into the minutes only while they are still at this version.
   */
  base_updated_at: string;
  status: MeetingDraftRowStatus;
  /** A `MeetingDraftFailure` from `@repo/validation`; set when failed. */
  failure_code: string | null;
  /**
   * `{ content, review }`: the drafted sections and what to check them
   * against. Read through the schemas in `@repo/validation`, never trusted
   * as typed.
   */
  result: Record<string, unknown> | null;
  requested_at: string;
  finished_at: string | null;
  /**
   * Who uploaded the recording the meeting had when this draft was asked
   * for. Set by a trigger, never by the API (#4504).
   */
  recording_uploaded_by?: string | null;
  /**
   * The members whose notes this draft was written from (#4935). The draft
   * goes with any of their accounts.
   */
  source_user_ids: string[];
  /**
   * What the draft was written from: each source's text and how it ranks
   * (`MinutesSource`), read through a check, never trusted as typed. Empty
   * on a draft from before several note-takers, whose `notes` is the one
   * source.
   */
  sources: unknown[];
}

/**
 * One note-taker's own notes for one meeting's unposted minutes
 * (`meeting_notes`, #4935, `spec/behavior/meetings.md` § Several
 * note-takers). A row is what makes a member a note-taker. Kept only while
 * the minutes are a draft, and never more than 30 days.
 */
export interface MeetingNote {
  meeting_id: string;
  chapter_id: string;
  user_id: string;
  /** As typed. Never logged. Empty while an added member has written nothing. */
  notes: string;
  /** Who added them; null when they joined themselves or are the author. */
  added_by: string | null;
  created_at: string;
  updated_at: string;
}

export const MEETING_RECORDING_ROW_STATUSES = [
  'uploading',
  'transcribing',
  'ready',
  'failed',
] as const;
export type MeetingRecordingRowStatus =
  (typeof MEETING_RECORDING_ROW_STATUSES)[number];

/**
 * One meeting's uploaded recording (`meeting_recordings`, #712): where its
 * upload and its transcription stand, and the transcript. At most one per
 * meeting; uploading again replaces it.
 *
 * The audio is in the `meeting-audio` bucket only until the transcript is
 * written or the transcription fails for good. The row, and the transcript
 * in it, is kept only while the minutes are a draft, as the officer's notes
 * are (`spec/behavior/meetings.md` § Uploading a recording).
 */
export interface MeetingRecording {
  meeting_id: string;
  chapter_id: string;
  /**
   * A fresh id per upload. The AI run carries it, so a run that finishes
   * after the officer uploaded again writes nothing.
   */
  upload_id: string;
  uploaded_by: string | null;
  /** Where the audio is, while it may still be there; null once deleted. */
  storage_path: string | null;
  /** The file's own name. Shown to the officer; never logged. */
  file_name: string;
  mime_type: string;
  size_bytes: number;
  /** What the officer's browser read off the file, then what the provider measured. */
  duration_seconds: number;
  /** When the officer confirmed the room was told it was being recorded. */
  notice_confirmed_at: string;
  /** When the members who were at the meeting were told; once per meeting. */
  attendees_notified_at: string | null;
  status: MeetingRecordingRowStatus;
  /** A `MeetingRecordingFailure` from `@repo/validation`; set when failed. */
  failure_code: string | null;
  /** The `ai_runs` row doing the work; null until it is queued. */
  run_id: string | null;
  /** The provider's id for the transcription while it is in progress. */
  provider_job_id: string | null;
  /** One line per speaker turn; set exactly when `ready`. Never logged. */
  transcript: string | null;
  speaker_count: number | null;
  created_at: string;
  finished_at: string | null;
}

/**
 * A meeting's uploaded minutes (`meeting_minutes_files`, #6313): the
 * chapter's own minutes file, kept beside Frapp's. At most one per meeting;
 * uploading again replaces it. The object is in the `documents` bucket under
 * `minutesFilePrefix` and is read only through the API, by members who may
 * read the minutes (`spec/behavior/meetings.md` § Uploaded minutes).
 */
export interface MeetingMinutesFile {
  meeting_id: string;
  chapter_id: string;
  /** A fresh id per upload; the object's folder under the meeting's prefix. */
  upload_id: string;
  storage_path: string;
  /** The file's own name, as the uploader's device gave it. */
  file_name: string;
  mime_type: string;
  size_bytes: number;
  /**
   * Who uploaded it. Account deletion keeps the user's row as a "Deleted
   * User" tombstone, so the id stays; the FK's `set null` is for a hard
   * delete of the row, which nothing does today.
   */
  uploaded_by: string | null;
  uploaded_at: string;
}

/**
 * How long a recording phone may go unheard before the list stops saying
 * it is recording: it beats every minute, so three missed beats (no signal,
 * the app killed) end the "is recording" line.
 */
export const LIVE_RECORDING_STALE_MS = 3 * 60_000;

/**
 * A phone recording a meeting right now (`meeting_live_recordings`): the
 * minutes, who, and when it was last heard from. A row not seen for
 * `LIVE_RECORDING_STALE_MS` counts as not recording.
 */
export interface MeetingLiveRecording {
  meeting_id: string;
  chapter_id: string;
  user_id: string;
  started_at: string;
  seen_at: string;
  /**
   * When the member was pushed "Recording may have stopped" for the lapse
   * in beats under way (#8045); null after the next beat. Optional so the
   * rows older code and fixtures build still type-check.
   */
  told_paused_at?: string | null;
  /**
   * The phone's last beat said its beats keep coming while it records
   * (an iPhone recording, not paused): only such a row is told.
   */
  watched?: boolean;
}
