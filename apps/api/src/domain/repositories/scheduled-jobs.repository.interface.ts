import type { EventAttendanceStatus } from '@repo/validation';
import type {
  DispatchEntityType,
  DispatchThreshold,
} from '../entities/scheduled-notification-dispatch.entity';
import type { ChatChannel } from '../entities/chat.entity';
import type { Task, TaskSeries } from '../entities/task.entity';

export const SCHEDULED_JOBS_REPOSITORY = 'SCHEDULED_JOBS_REPOSITORY';

export interface SweepEventRow {
  id: string;
  chapter_id: string;
  end_time: string;
}

/**
 * An event about to start. Carries the targeting fields because the reminder's
 * audience is resolved per event, and `name`/`start_time` because they are the
 * notification copy.
 */
export interface SweepUpcomingEventRow {
  id: string;
  chapter_id: string;
  name: string;
  start_time: string;
  /** Named in the reminder's body. Optional so older fixtures type-check. */
  location?: string | null;
  is_mandatory: boolean;
  /** Attendance by role (`eventAttendanceFor`): who the reminder reaches. */
  required_role_ids: string[] | null;
  optional_role_ids: string[] | null;
  excluded_role_ids: string[] | null;
  /** People one by one (#6304); optional so older fixtures type-check. */
  required_user_ids?: string[];
  optional_user_ids?: string[];
  excluded_user_ids?: string[];
  others_invited: boolean | null;
  /** Whom everyone leaves out (#8816); optional as the people lists are. */
  no_base_role?: EventAttendanceStatus | null;
  base_role_ids?: string[] | null;
  unheld_role_ids?: string[] | null;
}

export interface SweepTaskRow {
  id: string;
  chapter_id: string;
  assignee_id: string;
  created_by: string;
  title: string;
  /**
   * A sweep reads a window of due days or due times, so a task with no due
   * date (#5761) never comes back from one.
   */
  due_date: string;
  /** Set only on a task due at a time of day (#4003). */
  due_at?: string | null;
  /** The tier, role or group following it (#5473), told when it's overdue. */
  followed_by?: string | null;
  /** The group task it is a copy of (#4295 step 3), read for #5473. */
  group_id?: string | null;
}

/** A recruitment candidate whose follow-up comes due (#5934). */
export interface SweepRushFollowUpRow {
  id: string;
  chapter_id: string;
  display_name: string;
  /** `YYYY-MM-DD`. */
  follow_up_on: string;
  follow_up_note: string | null;
  follow_up_user_id: string;
}

/** An open, owned recruitment candidate, for the stale alert (#5934). */
export interface SweepRushOwnedRow {
  id: string;
  chapter_id: string;
  display_name: string;
  owner_id: string;
  closed_reason: string | null;
  bid_state: string;
  last_contact_on: string | null;
  created_at: string;
}

/**
 * A phone that said it was recording and has stopped beating without the
 * stop that clears its row (#8045): who to tell, and about which meeting.
 * `seen_at` is the last beat, which the claim compares against.
 */
export interface SilentLiveRecordingRow {
  meeting_id: string;
  chapter_id: string;
  user_id: string;
  seen_at: string;
  event_id: string | null;
  event_name: string;
}

export interface SweepPollRow {
  id: string;
  chapter_id: string;
  channel_id: string;
  expires_at: string;
}

/**
 * A Find a time card whose ending is still to come (#9181), with what says
 * who is in its conversation. `payload` is the stored card.
 */
export interface SweepFindTimeRow {
  id: string;
  chapter_id: string;
  channel: Pick<
    ChatChannel,
    | 'id'
    | 'type'
    | 'member_ids'
    | 'who_can_see'
    | 'who_can_post'
    | 'archived_at'
    | 'is_audit_log'
  >;
  payload: unknown;
}

/**
 * A chapter whose stored `theme_palette` an older engine wrote (#1165), with
 * the seed to re-derive it from.
 */
export interface StalePaletteRow {
  id: string;
  /**
   * `branding.colors.accent` as text, read with `->>` in the query itself.
   * The seed every palette writer uses (accent-engine.md §7), and also the
   * compare-and-set key for the write, so the two must be read the same way.
   * `null` when the chapter never picked an accent: the house seed.
   */
  seed: string | null;
}

/**
 * Data access for the scheduled sweeps (`ScheduledJobsService`).
 *
 * These reads are cross-chapter: a sweep runs across every chapter at once.
 * Rather than add a cross-chapter variant to separate chapter-scoped
 * repositories (events, tasks), the queries that only the scheduler
 * needs live behind this one port. It is not the only unscoped port here:
 * `IChapterDirectoryRepository`, `IChatPushDispatchRepository` and
 * `IChatChannelRepository.findPushRouting` are too.
 *
 * Every `find*` returns `[]` on a read failure (logged): a sweep that cannot
 * read its candidates must not send a partial batch, and the next tick
 * retries. The implementation documents each query's window semantics.
 */
/** The sweep's write for one series' next copy (#5119). */
export interface MaterializeTaskSeriesCopyInput {
  seriesId: string;
  /** The `next_due_date` the sweep read: the compare-and-set. */
  expectedNext: string;
  /**
   * The `latest_due_at` the sweep read, compared too: an officer's change of
   * the time of day moves it without moving `next_due_date`.
   */
  expectedLatestDueAt: string;
  /** The copy's day. Later than `expectedNext` when days were skipped. */
  occurrenceDate: string;
  /** The copy's due moment, when it has a time of day. */
  dueAt: string | null;
  /** When this copy is due in the rule's zone: the series' next trigger. */
  latestDueAt: string;
  /** The day after this copy, or null when the rule ends with it. */
  nextDueDate: string | null;
  /** End the series after this copy. */
  end: boolean;
}

export interface IScheduledJobsRepository {
  /**
   * Live repeating-task series whose latest copy is due at or before `now`,
   * oldest trigger first, at most `limit` (#5119). Cross-chapter: the sweep
   * reads every chapter's.
   */
  findDueTaskSeries(now: Date, limit: number): Promise<TaskSeries[]>;
  /**
   * Make one series' next copy and move the series on, atomically and only
   * while it still expects `expectedNext`. Null when another instance (or an
   * officer's edit) got there first, or the day already had its copy.
   */
  materializeTaskSeriesCopy(
    input: MaterializeTaskSeriesCopyInput,
  ): Promise<Task | null>;
  /**
   * End a live series that still expects `expectedNext`, with no copy (its
   * rule ran out, or its assignee left). False when another write moved it.
   */
  endTaskSeries(seriesId: string, expectedNext: string): Promise<boolean>;
  findEventsPendingAutoAbsent(
    endedAfter: Date,
    endedBefore: Date,
  ): Promise<SweepEventRow[]>;
  findEventsStartingBetween(
    startAfter: Date,
    startOnOrBefore: Date,
  ): Promise<SweepUpcomingEventRow[]>;
  /**
   * The event's `start_time` as stored now, or `null` when the event is gone.
   * Read after a reminder claim is won, so a move that landed between the
   * sweep's read and its claim is caught (#1550). Throws on a database error.
   */
  findEventStartTime(
    chapterId: string,
    eventId: string,
  ): Promise<string | null>;
  findIncompleteTasksDueBetween(
    dueOnOrAfter: string,
    dueOnOrBefore: string,
  ): Promise<SweepTaskRow[]>;
  /**
   * Open tasks due at a time of day whose `due_at` falls in `[from, to]`. The
   * day-based read above leaves these out: they are reminded by the hour.
   */
  findIncompleteTimedTasksDueBetween(
    from: Date,
    to: Date,
  ): Promise<SweepTaskRow[]>;
  findExpiredPollsPendingNotice(
    expiredAfter: Date,
    expiredBefore: Date,
  ): Promise<SweepPollRow[]>;
  /**
   * Every live Find a time card that says what to do once its answers are in
   * and hasn't done it: open or closed, in any chapter.
   */
  findUnendedFindTimes(): Promise<SweepFindTimeRow[]>;
  findChaptersWithStalePalette(
    engineVersion: number,
  ): Promise<StalePaletteRow[]>;
  /** Compare-and-set; `false` is a lost race. Throws on a database error. */
  writeRecomputedPalette(
    row: StalePaletteRow,
    columns: {
      theme_palette: Record<string, string>;
      theme_palette_engine_version: number;
    },
  ): Promise<boolean>;
  /** Open candidates with a follow-up for someone due in `[from, to]`. */
  findRushFollowUpsDueBetween(
    dueOnOrAfter: string,
    dueOnOrBefore: string,
  ): Promise<SweepRushFollowUpRow[]>;
  /** Every open candidate with an owner, across chapters. */
  findOwnedOpenRushCandidates(): Promise<SweepRushOwnedRow[]>;
  /**
   * Per chapter: whether the `rush` module is on, and its stale days (no
   * entry for a chapter with no settings row). Throws on a database error.
   */
  findRushChapters(chapterIds: readonly string[]): Promise<{
    enabledModules: Map<string, Record<string, boolean> | null>;
    staleDays: Map<string, number>;
  }>;
  /**
   * Watched recordings whose last beat is before `seenBefore` and after
   * `seenAfter`, not yet told, on minutes still in draft, across chapters
   * (#8045). Throws on a database error.
   */
  findSilentLiveRecordings(
    seenBefore: string,
    seenAfter: string,
    limit: number,
  ): Promise<SilentLiveRecordingRow[]>;
  /**
   * Claims a silent recording's push: sets `told_paused_at` only while the
   * row is still untold and still at the beat it was found at, so a beat
   * that arrived meanwhile or a second instance wins. Whether this caller
   * claimed it. Throws on a database error.
   */
  claimSilentLiveRecording(
    row: Pick<SilentLiveRecordingRow, 'meeting_id' | 'user_id' | 'seen_at'>,
    now: string,
  ): Promise<boolean>;
  /** `true` only for the caller that inserted the claim row. Never throws. */
  claimDispatch(
    chapterId: string,
    entityType: DispatchEntityType,
    entityId: string,
    threshold: DispatchThreshold,
    dueDate: string,
  ): Promise<boolean>;
  /** Compensates a claim whose send failed. Logs rather than throws. */
  releaseDispatch(
    chapterId: string,
    entityType: DispatchEntityType,
    entityId: string,
    threshold: DispatchThreshold,
    dueDate: string,
  ): Promise<void>;
}
