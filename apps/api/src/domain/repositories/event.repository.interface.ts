import { Event } from '../entities/event.entity';
import type { EventExcuse } from '../entities/event-excuse.entity';
import type { EventAttendance } from '../entities/event-attendance.entity';

/** One rebuilt occurrence's old id and the new one replacing it (#4620). */
export interface OccurrenceCarry {
  from: string;
  to: string;
}

/** The windows `IEventRepository.readActivityEvents` reads (ISO timestamps). */
export interface ActivityEventWindows {
  /**
   * Events that overlap it (`end_time >= endsAfter`,
   * `start_time <= startsBefore`); `null` reads none.
   */
  invited: { endsAfter: string; startsBefore: string } | null;
  /**
   * Events `userId` made that end at or after `endsAfter`, earliest start
   * first, at most `limit`; `null` reads none. An event with no recorded
   * creator is never one.
   */
  made: { endsAfter: string; limit: number } | null;
  /** Overlapping events, as `invited`; `null` reads none. */
  ended: { endsAfter: string; startsBefore: string } | null;
}

/** What `activity_event_reads` returns; each list earliest start first. */
export interface ActivityEventReads {
  invited: Event[];
  made: Event[];
  ended: Event[];
  /** The chapter's Alumni system role, or `null` when it has none. */
  alumni_role_id: string | null;
  /** The caller's own attendance rows on the events in the three lists. */
  attendance: EventAttendance[];
}

export const EVENT_REPOSITORY = 'EVENT_REPOSITORY';

export interface IEventRepository {
  findById(id: string, chapterId: string): Promise<Event | null>;
  /**
   * The chapter's events, earliest start first. `window` keeps only events
   * that overlap it (`end_time >= endsAfter` and `start_time <= startsBefore`),
   * so a caller after "what is coming up" does not read the chapter's whole
   * history.
   */
  findByChapter(
    chapterId: string,
    window?: { endsAfter: string; startsBefore: string },
  ): Promise<Event[]>;
  /**
   * The events among `ids` that are in this chapter, in no order. An id from
   * another chapter, or one that no longer exists, is left out.
   */
  findByIds(ids: readonly string[], chapterId: string): Promise<Event[]>;
  /**
   * Activity's event reads in one round trip (`activity_event_reads`,
   * #6061): the events on each window, the chapter's Alumni role, and the
   * caller's own attendance on those events. Nothing is narrowed by who may
   * see it; the caller applies the visibility rule to each list.
   */
  readActivityEvents(
    chapterId: string,
    userId: string,
    windows: ActivityEventWindows,
  ): Promise<ActivityEventReads>;
  /**
   * The generated instances of a recurring event, oldest first.
   *
   * Series operations must resolve children through this **before** deleting a
   * parent: `events.parent_event_id` is `on delete set null`, so deleting the
   * parent first nulls the very pointers the operation needs to find them.
   */
  findChildren(parentId: string, chapterId: string): Promise<Event[]>;
  create(data: Partial<Event>): Promise<Event>;
  /**
   * The event the create carrying this idempotency key made in the chapter,
   * or null (#3984).
   */
  findByClientMessageId(
    chapterId: string,
    clientMessageId: string,
  ): Promise<Event | null>;
  /**
   * Insert several rows in one statement, so they all land or none do. A
   * recurring series' generated occurrences go through here (#3235). An
   * empty list writes nothing.
   */
  createMany(data: Partial<Event>[]): Promise<Event[]>;
  update(id: string, chapterId: string, data: Partial<Event>): Promise<Event>;
  /**
   * `update`, written only while the row's `agenda_revision` is still
   * `agendaRevision` (#6483). `null` when it has moved (or the row is gone),
   * and then nothing was written. Two saves racing from the same revision:
   * the second waits on the first one's row lock, re-reads the moved
   * revision and writes nothing.
   */
  updateAtAgendaRevision(
    id: string,
    chapterId: string,
    data: Partial<Event>,
    agendaRevision: number,
  ): Promise<Event | null>;
  updateMany(
    ids: string[],
    chapterId: string,
    data: Partial<Event>,
  ): Promise<Event[]>;
  delete(id: string, chapterId: string): Promise<void>;
  deleteMany(ids: string[], chapterId: string): Promise<void>;
  /**
   * Delete the upcoming occurrences a series edit rebuilt (#4620), carrying
   * each `carry` pair's excuses, and an approved one's EXCUSED attendance
   * row, from the old meeting to the new one in the same transaction (RPC
   * `delete_replaced_occurrences`). Each pair's new meeting also takes over
   * the old one's `agenda` and `attachments` (#4934), replacing its own, so
   * pair only a rebuilt meeting with the one it replaces. Returns the pending and approved excuses
   * left on old rows no pair carried, deleted with them.
   */
  deleteReplacedOccurrences(
    ids: string[],
    chapterId: string,
    carry: readonly OccurrenceCarry[],
  ): Promise<EventExcuse[]>;
}
