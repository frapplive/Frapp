import { Inject, Injectable } from '@nestjs/common';
import { NEEDS_MINUTES_DAYS, can, minutesToWrite } from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import { isAiEnabled } from '#domain/utils/ai-enabled';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import { displayNamesById } from './display-names';
import type { Event } from '#domain/entities/event.entity';
import type { MeetingNote } from '#domain/entities/meeting.entity';
import { noteTakingRows } from './meeting-notes.service';
import { MeetingService } from './meeting.service';
import type { ActivityMinutesReads } from './meeting.service';

/**
 * A meeting on the calendar that ended in the last 30 days with no minutes
 * (#5949): Activity's Write minutes row, for a holder of `meetings:record`.
 */
export interface ActivityMinutesToWrite {
  event_id: string;
  name: string;
  start_time: string;
  end_time: string;
}

/** Minutes the caller started and hasn't posted (#5949). */
export interface ActivityMinutesDraft {
  meeting_id: string;
  /** Null for minutes started with no meeting, until one is linked. */
  event_id: string | null;
  /** The meeting's name as the minutes hold it. */
  name: string;
  event_start_time: string;
  /** Whether anything is in them yet (`MeetingListFacts.started`). */
  started: boolean;
  /** Who is recording them on their phone right now, else null. */
  recording_by: string | null;
  /** That member's name, when it isn't the caller; else null. */
  recording_by_name: string | null;
}

/**
 * Another officer's unposted minutes the caller takes notes on: one they
 * were added to, or joined by writing (#4935, #5949).
 */
export interface ActivityNoteTaking {
  meeting_id: string;
  event_id: string;
  name: string;
  event_start_time: string;
  /** Who is writing the minutes. */
  author_name: string;
  /** They have notes on it already. */
  joined: boolean;
  /** The author or an editor added them. */
  added: boolean;
}

/** Activity's minutes rows (#5949, `spec/behavior/activity.md` § Minutes). */
export interface ActivityMinutes {
  to_write: ActivityMinutesToWrite[];
  drafts: ActivityMinutesDraft[];
  taking_notes: ActivityNoteTaking[];
}

/**
 * Whether To write is drawn for a caller with `permissions`: an officer who
 * records minutes. Activity reads To write's events only for them.
 */
export function writesMinutes(permissions: readonly string[]): boolean {
  return can(SystemPermissions.MEETINGS_RECORD, permissions);
}

/**
 * The events To write looks at: those that overlap the last
 * `NEEDS_MINUTES_DAYS` days up to now (`minutesToWrite` keeps the ended
 * meetings among them).
 */
export function minutesToWriteWindow(now: number): {
  endsAfter: string;
  startsBefore: string;
} {
  return {
    endsAfter: new Date(now - NEEDS_MINUTES_DAYS * DAY_MS).toISOString(),
    startsBefore: new Date(now).toISOString(),
  };
}

/** The caller's own drafts read at most; a secretary keeps a handful. */
const DRAFT_LIMIT = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The minutes waiting on the caller, for Activity's To do (#5949; Paul,
 * 2026-11-24: the Meetings list page is gone, so what it asked of an officer
 * lives here). Each list goes through the rule that already owns it:
 *
 * - **To write** (only for `meetings:record`): the events the caller can see
 *   (handed in: Activity reads them with its other event lists,
 *   `EventService.activityReads`) that ended in the last
 *   `NEEDS_MINUTES_DAYS` days and whose name reads as a meeting
 *   (`minutesToWrite`), less those with minutes by anyone, a draft the
 *   caller can't read included (`MeetingService.activityReads`), and
 *   those marked "No minutes" (`meeting_no_minutes`; the events are already
 *   the caller's, so the marks need no read rule of their own).
 * - **Drafts**: the caller's own unposted minutes they may still read
 *   (`MeetingService.activityReads`).
 * - **Taking notes**: other officers' drafts the caller is a note-taker on,
 *   added or joined, by note-taking's own rule (`noteTakingRows`, which
 *   `MeetingNotesService.listForUser` applies too), on a server with AI on,
 *   where note-taking's routes exist.
 *
 * Most of it is one round trip (`MeetingService.activityReads`, #6061
 * step 2), after To write's events, which Activity reads with its other event
 * lists: which of those have minutes or are marked "No minutes", the caller's
 * drafts with their facts, and the caller's note-taker rows. Who may read
 * which draft is still `MeetingService`'s rule, which reads the drafts'
 * events when there are any. A recorder's name is read when someone else is
 * recording, and Taking notes reads the drafts the caller's note rows name, by
 * id (#6434), and the roster, when the caller has note rows
 * (`draftsVisibleTo`). The members table is read through its repository, as
 * this module does the chat ones, rather than importing its feature module:
 * an import would move that module's routes in the OpenAPI document.
 * The caller's module check is `ActivityService`'s: it asks only while the
 * chapter has Meetings on.
 */
@Injectable()
export class ActivityMinutesService {
  constructor(
    private readonly meetings: MeetingService,
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
  ) {}

  /**
   * `endedEvents` is the events the caller may see in
   * {@link minutesToWriteWindow}, read only for To write (a caller holding
   * `meetings:record`); Activity reads them with its other event lists.
   */
  async listFor(
    chapterId: string,
    userId: string,
    permissions: readonly string[],
    now: number,
    endedEvents: () => Promise<Event[]>,
  ): Promise<ActivityMinutes> {
    // The meetings that ended in the window, newest first, before asking
    // which have minutes, so that read names only these.
    const ended = writesMinutes(permissions)
      ? minutesToWrite(await endedEvents(), new Set(), now).needs
      : [];
    // An editor opens every draft as its editor, so takes notes on none, and
    // note-taking's routes exist only on a server with AI on.
    const notes =
      isAiEnabled() && !can(SystemPermissions.MEETINGS_EDIT, permissions);
    const reads = await this.meetings.activityReads(chapterId, userId, {
      endedEventIds: ended.map((event) => event.id),
      draftLimit: DRAFT_LIMIT,
      notes,
    });
    const [drafts, takingNotes] = await Promise.all([
      this.drafts(userId, reads.drafts),
      notes
        ? this.takingNotes(chapterId, userId, permissions, reads.notes)
        : Promise.resolve([]),
    ]);
    return {
      to_write: this.toWrite(ended, reads),
      drafts,
      taking_notes: takingNotes,
    };
  }

  private toWrite(
    ended: ReturnType<typeof minutesToWrite>['needs'],
    reads: ActivityMinutesReads,
  ): ActivityMinutesToWrite[] {
    return ended
      .filter(
        (event) =>
          !reads.withMinutes.has(event.id) && !reads.noMinutes.has(event.id),
      )
      .map((event) => ({
        event_id: event.id,
        name: event.name,
        start_time: event.start_time,
        end_time: event.end_time ?? event.start_time,
      }));
  }

  private async drafts(
    userId: string,
    { rows, facts }: ActivityMinutesReads['drafts'],
  ): Promise<ActivityMinutesDraft[]> {
    const recorders = rows.flatMap((row) => {
      const by = facts.get(row.id)?.recording_by;
      return by && by !== userId ? [by] : [];
    });
    const names = await displayNamesById(this.userRepo, recorders);
    return rows.map((row) => {
      const fact = facts.get(row.id);
      const recordingBy = fact?.recording_by ?? null;
      return {
        meeting_id: row.id,
        event_id: row.event_id,
        name: row.event_name,
        event_start_time: row.event_start_time,
        started: fact?.started ?? false,
        recording_by: recordingBy,
        recording_by_name:
          recordingBy && recordingBy !== userId
            ? names.get(recordingBy) || null
            : null,
      };
    });
  }

  private async takingNotes(
    chapterId: string,
    userId: string,
    permissions: readonly string[],
    mine: MeetingNote[],
  ): Promise<ActivityNoteTaking[]> {
    // Only minutes the member has notes on (added, or joined by writing)
    // wait on them, so with none there is nothing more to read.
    if (mine.length === 0) return [];
    const [drafts, identities] = await Promise.all([
      // Read by the note rows' ids, so a noted draft stays listed however
      // many newer meetings the chapter has (#6434).
      this.meetings.draftsVisibleTo(chapterId, userId, {
        meetingIds: mine.map((row) => row.meeting_id),
      }),
      this.memberRepo.findChapterMemberIdentities(chapterId),
    ]);
    const rows = noteTakingRows({
      userId,
      canRecord: can(SystemPermissions.MEETINGS_RECORD, permissions),
      drafts,
      mine,
      identities,
    });
    return (
      rows
        // An officer who records minutes may join any draft; only the ones
        // they are in wait on them.
        .filter((row) => row.joined || row.added)
        .sort(
          (a, b) =>
            Date.parse(b.event_start_time) - Date.parse(a.event_start_time),
        )
        .map((row) => ({
          meeting_id: row.meeting_id,
          event_id: row.event_id,
          name: row.event_name,
          event_start_time: row.event_start_time,
          author_name: row.author_name,
          joined: row.joined,
          added: row.added,
        }))
    );
  }
}
