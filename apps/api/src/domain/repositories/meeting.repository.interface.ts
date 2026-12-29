import type { MeetingType } from '@repo/validation';
import {
  DeletedMinutes,
  Meeting,
  MeetingLiveRecording,
  MeetingNote,
  MeetingSummary,
  MeetingTemplate,
  MeetingWithoutTranscript,
  RestoreMinutesOutcome,
  ReadersTranscriptDue,
} from '../entities/meeting.entity';

export const MEETING_REPOSITORY = 'MEETING_REPOSITORY';

/** What `IMeetingRepository.readActivityMinutes` reads. */
export interface ActivityMinutesReadOptions {
  /** The ended events To write asks about; empty asks about none. */
  endedEventIds: readonly string[];
  /** The caller's own drafts read at most; 0 reads none. */
  draftLimit: number;
  /** A live recording heard from before this (ISO) is not live. */
  liveSince: string;
  /** Whether to read the caller's own note-taker rows. */
  notes: boolean;
}

/** What `activity_minutes_reads` returns (#6061 step 2). */
export interface ActivityMinutesReadRows {
  /** Of the ended events, those with minutes of any status, whoever's. */
  with_minutes: string[];
  /** Of the ended events, those marked "No minutes". */
  no_minutes: string[];
  /** The caller's own unposted minutes, newest meeting first. */
  drafts: Meeting[];
  /** Of the drafts, those a recording that hasn't failed was made for. */
  recorded: string[];
  /** Of the drafts, those someone has written notes on. */
  with_notes: string[];
  /** Who is recording each draft right now. */
  live_recorders: { meeting_id: string; user_id: string }[];
  /** The caller's own `meeting_notes` rows, when asked for. */
  notes: MeetingNote[];
}

/** The fields a save may write; the service decides every one of them. */
export type MeetingWrite = Partial<
  Pick<
    Meeting,
    | 'event_id'
    | 'event_name'
    | 'event_start_time'
    | 'meeting_type'
    | 'other_label'
    | 'status'
    | 'content'
    | 'updated_by'
    | 'posted_by'
    | 'posted_at'
    | 'readers_added'
    | 'event_linked_at'
    | 'event_link_undo'
  >
>;

export interface IMeetingRepository {
  findById(chapterId: string, id: string): Promise<Meeting | null>;
  /** The chapter's minutes among `ids`, in no order; missing ids are left out. */
  findByIds(chapterId: string, ids: readonly string[]): Promise<Meeting[]>;
  /**
   * Of `ids`, the posted minutes in `chapterId`, without their transcripts
   * (#5949): what a Documents list needs of each, read on every open.
   */
  findPostedSummaries(
    chapterId: string,
    ids: readonly string[],
  ): Promise<MeetingSummary[]>;
  findByEvent(chapterId: string, eventId: string): Promise<Meeting | null>;
  /** The chapter's minutes, newest meeting first, at most `limit`. */
  findByChapter(chapterId: string, limit: number): Promise<MeetingSummary[]>;
  /**
   * The chapter's unposted minutes that have an event, newest meeting first,
   * at most `limit`: the drafts an officer who records minutes may join
   * (#6434), without reading posted minutes to find them.
   */
  findDrafts(chapterId: string, limit: number): Promise<Meeting[]>;
  /**
   * Every chapter's drafts linked to a meeting after `after` and at or before
   * `before`: whose recording may still owe its people a notice (#8302).
   */
  findLinkedBetween(after: string, before: string): Promise<Meeting[]>;
  /**
   * Activity's Minutes reads in one round trip (`activity_minutes_reads`,
   * #6061): which ended events have minutes or are marked "No minutes", the
   * caller's own drafts with their recorded, notes and live-recorder facts,
   * and the caller's own note-taker rows. Nothing is narrowed by who may read
   * it beyond being the caller's own; the caller applies the read rule.
   */
  readActivityMinutes(
    chapterId: string,
    userId: string,
    options: ActivityMinutesReadOptions,
  ): Promise<ActivityMinutesReadRows>;
  /**
   * Posted minutes for meetings held at or after `since`, newest meeting
   * first, at most `limit`: a narrow read for a caller that wants only the
   * latest few.
   */
  findPostedSince(
    chapterId: string,
    since: string,
    limit: number,
  ): Promise<MeetingWithoutTranscript[]>;
  /**
   * Posted minutes of one type for meetings held before `before`, newest
   * meeting first, at most `limit`: the few earlier minutes a draft reads
   * (#5477). Read without `transcript`, which no reader of them uses (#5549).
   */
  findPostedBefore(
    chapterId: string,
    before: string,
    /** One type, or null for every type but Standards (#5534). */
    meetingType: MeetingType | null,
    limit: number,
  ): Promise<MeetingWithoutTranscript[]>;
  /**
   * Every chapter's posted minutes that keep a whole transcript and have a
   * blank one for readers (#9375), last asked for before `triedBefore` or
   * never, newest first, at most `limit`.
   */
  findReadersTranscriptsDue(
    triedBefore: string,
    limit: number,
  ): Promise<ReadersTranscriptDue[]>;
  /** Records that these minutes' readers' transcripts were asked for. */
  markReadersTranscriptsTried(
    ids: readonly string[],
    at: string,
  ): Promise<void>;
  /**
   * Writes what readers see of the transcript, if the minutes are still as
   * posted at `postedAt` and it is blank. Not an edit: `updated_at` stays.
   * False when nothing was written.
   */
  saveReadersTranscript(
    chapterId: string,
    id: string,
    postedAt: string,
    text: string,
  ): Promise<boolean>;
  /**
   * Of `meetingIds`, the minutes a recording was used for: a recording row
   * that hasn't failed. A recording that went to posted minutes leaves its
   * transcript on them; this covers drafts, whose recording is its own row.
   * Restated in SQL by `activity_minutes_reads` (`recorded`), and changes
   * with it.
   */
  findRecordedIds(
    chapterId: string,
    meetingIds: readonly string[],
  ): Promise<Set<string>>;
  /**
   * Of `meetingIds`, the minutes someone has written notes on. Restated in
   * SQL by `activity_minutes_reads` (`with_notes`), and changes with it.
   */
  findWithNotesIds(
    chapterId: string,
    meetingIds: readonly string[],
  ): Promise<Set<string>>;
  /**
   * Who is recording each of `meetingIds` right now, by meeting id: rows
   * seen at or after `seenSince`. Restated in SQL by `activity_minutes_reads`
   * (`live_recorders`), and changes with it.
   */
  findLiveRecorders(
    chapterId: string,
    meetingIds: readonly string[],
    seenSince: string,
  ): Promise<Map<string, string>>;
  /** Every recording in the chapter heard from at or after `seenSince`. */
  findLiveRecordings(
    chapterId: string,
    seenSince: string,
  ): Promise<MeetingLiveRecording[]>;
  /**
   * Marks `userId` as recording the minutes now (insert or refresh).
   * `watched`: the phone's beats keep coming while it records, so the
   * silent-recording sweep may tell the member when they stop (#8045).
   */
  markLiveRecording(
    chapterId: string,
    meetingId: string,
    userId: string,
    now: string,
    watched?: boolean,
  ): Promise<void>;
  /** The phone stopped recording: its row goes, if it is still theirs. */
  clearLiveRecording(
    chapterId: string,
    meetingId: string,
    userId: string,
  ): Promise<void>;
  /**
   * Resolves to `null` when the event already has minutes (the unique index
   * on `event_id` won), so the caller can answer with the ones that exist.
   */
  create(data: Partial<Meeting>): Promise<Meeting | null>;
  /**
   * Writes `data` only while the row is still at `expectedUpdatedAt`, so two
   * officers saving the same minutes can't silently overwrite each other.
   * `null` when the row moved on or is gone.
   */
  update(
    chapterId: string,
    id: string,
    expectedUpdatedAt: string,
    data: MeetingWrite,
  ): Promise<Meeting | null>;
  /**
   * Deletes minutes with everything that goes with them, held for
   * `restoreDeleted` until `settleDeletedBefore`. `false` when there were
   * none.
   */
  delete(chapterId: string, id: string, deletedBy: string): Promise<boolean>;
  /**
   * Puts back minutes `restoredBy` deleted after `deletedSince`, as they
   * were.
   */
  restoreDeleted(
    chapterId: string,
    id: string,
    restoredBy: string,
    deletedSince: string,
  ): Promise<RestoreMinutesOutcome>;
  /**
   * Ends Undo for everything deleted by `before`, in every chapter: nothing
   * can be put back from here. Resolves to every one still to be dropped,
   * those an earlier call ended included.
   */
  settleDeletedBefore(
    before: string,
  ): Promise<Pick<DeletedMinutes, 'chapter_id' | 'meeting_id'>[]>;
  /** Forgets deleted minutes, once their stored files are gone. */
  dropDeleted(chapterId: string, id: string): Promise<void>;
  findTemplate(chapterId: string): Promise<MeetingTemplate | null>;
  upsertTemplate(
    chapterId: string,
    sections: string[],
    updatedBy: string,
  ): Promise<MeetingTemplate>;
}
