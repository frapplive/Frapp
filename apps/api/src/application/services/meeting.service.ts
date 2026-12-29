import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  EMPTY_MEETING_CONTENT,
  MEETING_LIST_LIMIT,
  MEETING_TEXT_MAX_LENGTH,
  MeetingTabledItemSchema,
  agendaMatterKey,
  STANDARDS_MEETING_REFUSAL,
  STANDARDS_MEETING_TYPE,
  isMeetingType,
  normalizeMeetingSections,
  eventSeriesKey,
  minutesDecided,
  minutesGist,
  minutesInShort,
  isMeetingContentEmpty,
  guessMeetingType,
  MINUTES_WITHOUT_MEETING_NAME,
  readMeetingContent,
  minutesActionItemMatchKey,
  type MeetingActionItem,
  type MeetingContent,
  type MeetingTabledItem,
  type MeetingSectionKey,
  type EventTiming,
  type MeetingType,
  type MinutesCardPayload,
  readEventAgenda,
  withAgendaTabled,
  ACTIVE_ROLE_SYSTEM_KEY,
  BASE_ROLE_SYSTEM_KEYS,
  channelAccessEntry,
  normalizeChannelAccessList,
  isMinutesFolderName,
} from '@repo/validation';
import { MEETING_REPOSITORY } from '#domain/repositories/meeting.repository.interface';
import type {
  IMeetingRepository,
  MeetingWrite,
} from '#domain/repositories/meeting.repository.interface';
import { ATTENDANCE_REPOSITORY } from '#domain/repositories/attendance.repository.interface';
import type { IAttendanceRepository } from '#domain/repositories/attendance.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import {
  LIVE_RECORDING_STALE_MS,
  MINUTES_DELETE_UNDO_MS,
  MINUTES_LINK_UNDO_MS,
  type Meeting,
  type MeetingNote,
  type MeetingSummary,
  type MeetingWithoutTranscript,
} from '#domain/entities/meeting.entity';
import type { Event } from '#domain/entities/event.entity';
import { SystemPermissions } from '#domain/constants/permissions';
import { EventService } from './event.service';
import { RbacService, type ChapterMemberAccess } from './rbac.service';
import { NotificationService } from './notification.service';
import { isInvited, type EventViewer } from './event-role-targeting';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { SupabaseQueryError } from '../../infrastructure/supabase/supabase-query-error';
import { PG_UNIQUE_VIOLATION } from '#domain/constants/postgres-error-codes';
import { chunkIds } from '#domain/utils/chunk-ids';
import {
  actionItemNamedMembers,
  keepActionItemWho,
  normalizedActionItemWho,
} from '#domain/utils/minutes-action-item-who';
import type { EnabledModules } from './module-gate';
import {
  CHAPTER_DOCUMENT_REPOSITORY,
  type IChapterDocumentRepository,
} from '#domain/repositories/chapter-document.repository.interface';
import {
  CHAPTER_DOCUMENT_FOLDER_REPOSITORY,
  type IChapterDocumentFolderRepository,
} from '#domain/repositories/chapter-document-folder.repository.interface';
import {
  MINUTES_ROOT_FOLDER_KEY,
  type ChapterDocumentFolder,
  type MinutesRowLists,
} from '#domain/entities/chapter-document.entity';
import {
  documentListsAdmit,
  folderListsByName,
  listsInPlay,
  defaultFolderList,
  minutesListsAdmit,
  tiersAFolderKeeps,
} from '#domain/utils/document-access';
import type { ChannelAccessHolder } from '#domain/utils/channel-access';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

/** A Minutes list row's facts beyond the row (`MeetingService.listFacts`). */
export interface MeetingListFacts {
  series_key: string | null;
  series_rule: string | null;
  decision_count: number;
  action_item_count: number;
  recorded: boolean;
  /** The TL;DR's first line, for the list row to say what happened. */
  gist: string | null;
  /** The TL;DR's first lines, and what was decided, for the meeting's ticket. */
  in_short: string[];
  decided: string[];
  /** The event's type, whose color the ticket wears, when the viewer sees it. */
  event_type_id: string | null;
  /** How the event is timed, and its days when it is dated; as `event_type_id`. */
  event_timing: EventTiming | null;
  event_start_date: string | null;
  event_end_date: string | null;
  /**
   * Whether anything is in the minutes yet: a written section, someone's
   * notes, or a recording. A draft without is "Not started", not "Drafting"
   * (Paul, 2026-11-20).
   */
  started: boolean;
  /** Who is recording the meeting on their phone right now, else `null`. */
  recording_by: string | null;
}

/** The drafts' facts `listFacts` reads unless it is handed them. */
interface DraftFactReads {
  recorded: Set<string>;
  withNotes: Set<string>;
  recorders: Map<string, string>;
}

/** What `MeetingService.activityReads` returns (#5949, #6061 step 2). */
export interface ActivityMinutesReads {
  withMinutes: Set<string>;
  noMinutes: Set<string>;
  drafts: { rows: Meeting[]; facts: Map<string, MeetingListFacts> };
  notes: MeetingNote[];
}

/**
 * What Documents shows of posted minutes on their row (#5949,
 * `spec/behavior/chapter-docs.md` § Minutes): the meeting's name and start
 * as the minutes hold them, and the same facts the Minutes list drew.
 */
export interface PostedMinutesFacts {
  meeting_id: string;
  event_name: string;
  event_start_time: string;
  meeting_type: MeetingType;
  other_label: string | null;
  decision_count: number;
  action_item_count: number;
  /** Whether a recording's transcript is kept with the minutes. */
  recorded: boolean;
  /** The TL;DR's first line. */
  gist: string | null;
  /** The TL;DR's first lines, and what was decided, for the meeting's ticket. */
  in_short: string[];
  decided: string[];
}

/**
 * What happened to posted minutes: they were just posted, or saved again.
 * `tasks` is set only on a post that asked for its named action items to
 * become tasks (#6449), with the chapter's modules as the request read them.
 */
export interface PostedMinutesChange {
  reason: 'posted' | 'edited';
  actorId: string;
  tasks?: { enabledModules: EnabledModules };
  /** Send the action items that only tell someone, as they post. */
  messages?: true;
}

/**
 * What a feature does each time posted minutes are saved: when they are
 * posted, and on every edit after. See `MeetingService.onPostedMinutesSaved`.
 */
export type PostedMinutesListener = (
  meeting: Meeting,
  change: PostedMinutesChange,
) => Promise<void>;

/**
 * What a feature does once a link to a meeting stands: the recording notice
 * waits for an audience (`meetings.md` § Recording notice).
 */
export type MinutesLinkedListener = (meeting: Meeting) => Promise<void>;

/**
 * What a feature does once minutes are deleted for good: what the database
 * can't reach, such as a stored file (uploaded minutes, #6313).
 */
export type MinutesDeletedListener = (deleted: {
  chapterId: string;
  meetingId: string;
}) => Promise<void>;

/**
 * Which drafts `MeetingService.draftsVisibleTo` reads: one event's, or the
 * ones named by id, with the chapter's newest drafts too when `everyDraft`.
 */
export type DraftScope =
  { eventId: string } | { meetingIds: readonly string[]; everyDraft?: boolean };

/** Who checked in, by the event's own attendance record. */
export interface MeetingAttendees {
  present: string[];
  late: string[];
  excused: string[];
}

/** What a reader gets for one set of minutes. */
export interface MeetingView {
  meeting: Meeting;
  content: MeetingContent;
  /** The chapter's template, in order. */
  sections: MeetingSectionKey[];
  /** `null` when the event is gone. */
  attendees: MeetingAttendees | null;
  /** The event's end, read live; `null` when the event is gone. */
  event_end_time: string | null;
  can_edit: boolean;
  can_delete: boolean;
  /**
   * Whether the viewer reads the transcript word for word, which says who
   * owes the chapter money (#9375): an officer who can edit these. Someone
   * who started them and has since handed the role on reads what members do.
   */
  reads_whole_transcript: boolean;
}

/** A section-by-section change; a section left out keeps what is stored. */
export type MeetingContentPatch = Partial<MeetingContent>;

export interface StartMeetingInput {
  meeting_type: string;
  other_label?: string | null;
  /**
   * The meeting's event. At most one of this and `new_event`; with neither,
   * the minutes start with no meeting and are linked to one later (Paul,
   * 2026-11-20), which they need before they can be posted.
   */
  event_id?: string;
  /**
   * A meeting with no event gets one now, with the audience the officer
   * picks (`meetings.md` § Workflow, step 1): everyone, or only the members
   * holding `role_ids`. Nobody is required to attend and it carries no
   * points, so a meeting written up afterwards never marks anyone absent.
   */
  new_event?: {
    name: string;
    start_time: string;
    end_time: string;
    /** Empty or omitted: everyone in the chapter. */
    role_ids?: string[];
  };
}

export interface UpdateMeetingInput {
  /** The `updated_at` the editor loaded; a save over a newer one is refused. */
  expected_updated_at: string;
  /**
   * Readers these minutes add past their folder's lists (#7890): `role:` and
   * `tier:` entries of this chapter, or `null` for none. The event's invite
   * still caps who reads.
   */
  readers_added?: string[] | null;
  meeting_type?: string;
  other_label?: string | null;
  content?: MeetingContentPatch;
}

/** What the read rule (`readable`) looks at on a set of minutes. */
type MeetingReadFacts = Pick<
  Meeting,
  'id' | 'event_id' | 'status' | 'created_by'
>;

/**
 * The lists half of the read rule (#7889) for one reader over some posted
 * minutes, by meeting id: whether they pass the lists of the Documents row
 * that files them (`minutesListsAdmit`).
 */
type ListsPass = (meetingId: string) => boolean;

/** Every reader passes: a `meetings:edit` holder, or nothing posted in play. */
/** How far back `settleLinks` looks for a link nobody was told about yet. */
const LINK_SETTLE_LOOKBACK_MS = 24 * 60 * 60_000;

const EVERY_LIST_PASSES: ListsPass = () => true;

/**
 * The lists of the rows that file some minutes, read once and asked per
 * reader (`MeetingService.minutesLists`).
 */
interface MinutesLists {
  /** Whether any list is in play, and whether one names a group. */
  inPlay: { any: boolean; groups: boolean };
  admits(meetingId: string, holder: ChannelAccessHolder): boolean;
}

interface ViewerAccess {
  canEditAny: boolean;
  canDelete: boolean;
  canRecord: boolean;
}

/**
 * Meeting minutes written by hand (`spec/behavior/meetings.md`, #4312). No
 * model call happens here; the AI draft builds on these rows later.
 *
 * Who reads what (§ Who can read minutes):
 * - posted minutes: the members the event invites, by the event's own read
 *   rule (`EventService.findById` with a viewer), so an Exec meeting's minutes
 *   are exec-only without a setting of their own, AND who pass the lists of
 *   the Documents folder they are filed in, or the readers they add (#7889;
 *   Paul, 2026-12-14: chapter minutes don't reach new members by default).
 *   The invite is a ceiling and the folder decides within it
 *   (`minutesListsAdmit`). Minutes whose event was deleted have no audience
 *   and are read only by `meetings:edit` holders.
 * - a draft: its author and `meetings:edit` holders. Another officer who
 *   tries to start minutes for the same event learns only that some exist.
 *
 * Who writes (§ Permissions): `meetings:record` starts minutes; the author
 * and `meetings:edit` holders edit and post them; `meetings:delete` deletes,
 * and an author may throw away their own unposted draft.
 */
@Injectable()
export class MeetingService {
  private readonly logger = new Logger(MeetingService.name);
  private readonly postedListeners: PostedMinutesListener[] = [];
  private readonly linkedListeners: MinutesLinkedListener[] = [];
  private readonly deletedListeners: MinutesDeletedListener[] = [];

  constructor(
    @Inject(MEETING_REPOSITORY)
    private readonly meetingRepo: IMeetingRepository,
    @Inject(ATTENDANCE_REPOSITORY)
    private readonly attendanceRepo: IAttendanceRepository,
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    private readonly events: EventService,
    private readonly rbac: RbacService,
    private readonly notifications: NotificationService,
    @Inject(CHAPTER_DOCUMENT_REPOSITORY)
    private readonly documents: IChapterDocumentRepository,
    @Inject(CHAPTER_DOCUMENT_FOLDER_REPOSITORY)
    private readonly folders: IChapterDocumentFolderRepository,
  ) {}

  /**
   * Runs `listener` after minutes are posted and after each later save of
   * posted minutes, so what is made from them follows them (suggested tasks,
   * #4313). A feature registers in its own `onModuleInit`. The save has
   * already happened: a listener that fails is reported and never fails the
   * officer's post or edit, so each must be safe to run again on the next
   * save.
   */
  onPostedMinutesSaved(listener: PostedMinutesListener): void {
    this.postedListeners.push(listener);
  }

  /**
   * Runs `listener` once minutes linked to a meeting can no longer be
   * unlinked: as they post, or from the sweep once Undo has passed
   * (`settleLinks`). More than one call can name the same minutes, so a
   * listener must be safe to run again. A failure is reported and never
   * fails the post.
   */
  onMinutesLinked(listener: MinutesLinkedListener): void {
    this.linkedListeners.push(listener);
  }

  /**
   * Runs `listener` once deleted minutes can no longer be brought back, from
   * the sweep (`settleDeleted`). A failure is reported and the next sweep
   * asks again, so a listener must be safe to run again.
   */
  onMinutesDeleted(listener: MinutesDeletedListener): void {
    this.deletedListeners.push(listener);
  }

  /** Whether every one of them did its part. */
  private async tellDeletedListeners(
    chapterId: string,
    meetingId: string,
  ): Promise<boolean> {
    let done = true;
    for (const listener of this.deletedListeners) {
      try {
        await listener({ chapterId, meetingId });
      } catch (error) {
        done = false;
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'meeting-deleted-listener',
          message: `a follow-up to deleting minutes ${meetingId} failed`,
          error,
        });
      }
    }
    return done;
  }

  private async tellPostedListeners(
    meeting: Meeting,
    change: PostedMinutesChange,
  ): Promise<void> {
    for (const listener of this.postedListeners) {
      try {
        await listener(meeting, change);
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'meeting-posted-listener',
          message: `a follow-up to saving minutes ${meeting.id} failed`,
          error,
        });
      }
    }
  }

  /** The minutes the viewer may read, newest meeting first. */
  async list(
    chapterId: string,
    viewerId: string,
    eventId?: string,
  ): Promise<MeetingSummary[]> {
    const rows = eventId
      ? await this.meetingRepo
          .findByEvent(chapterId, eventId)
          .then((row) => (row ? [toMeetingSummary(row)] : []))
      : await this.meetingRepo.findByChapter(chapterId, MEETING_LIST_LIMIT);
    return this.readableRows(chapterId, viewerId, rows);
  }

  /**
   * The Minutes list (#5290): the minutes the viewer may read, as `list`,
   * with each row's facts (`listFacts`). The events the read rule already
   * loaded are reused, so the list reads each event once.
   */
  async listWithFacts(
    chapterId: string,
    viewerId: string,
    eventId?: string,
  ): Promise<{ rows: MeetingSummary[]; facts: Map<string, MeetingListFacts> }> {
    const all = eventId
      ? await this.meetingRepo
          .findByEvent(chapterId, eventId)
          .then((row) => (row ? [toMeetingSummary(row)] : []))
      : await this.meetingRepo.findByChapter(chapterId, MEETING_LIST_LIMIT);
    const { rows, events } = await this.readableWithEvents(
      chapterId,
      viewerId,
      all,
    );
    const facts = await this.listFacts(chapterId, viewerId, rows, events);
    return { rows, facts };
  }

  /**
   * What the Minutes list shows on each row beyond the row itself (#5290):
   * the series its event belongs to (`eventSeriesKey`, the rule the apps'
   * Events lists key a series by) with the first event's repeat rule, how
   * many decisions and action items it holds, and whether a recording was
   * used. `known` holds events already read for this viewer; only the rest
   * are read, then the series' first events, then the drafts' recordings. An
   * event the viewer can't see (an editor reading every row) gives no series.
   */
  async listFacts(
    chapterId: string,
    viewerId: string,
    rows: readonly MeetingSummary[],
    known: ReadonlyMap<string, Event> = new Map(),
    options: {
      /** The drafts' facts, when they were read already (`activityReads`). */
      draftFacts?: DraftFactReads;
      /**
       * `false` reads no events for the series facts and serves them null:
       * for a caller that draws none (Activity's Drafts, #6061 step 2).
       */
      series?: boolean;
    } = {},
  ): Promise<Map<string, MeetingListFacts>> {
    const series = options.series !== false;
    const events = new Map(known);
    if (series) {
      const unread = rows.flatMap((row) =>
        row.event_id && !events.has(row.event_id) ? [row.event_id] : [],
      );
      for (const event of await this.visibleEvents(
        chapterId,
        viewerId,
        unread,
      )) {
        events.set(event.id, event);
      }
      const headIds = [...events.values()].flatMap((event) =>
        event.parent_event_id && !events.has(event.parent_event_id)
          ? [event.parent_event_id]
          : [],
      );
      for (const head of await this.visibleEvents(
        chapterId,
        viewerId,
        headIds,
      )) {
        events.set(head.id, head);
      }
    }
    const drafts = rows.flatMap((row) =>
      row.status === 'draft' ? [row.id] : [],
    );
    const { recorded, withNotes, recorders } =
      options.draftFacts ?? (await this.readDraftFacts(chapterId, drafts));

    const facts = new Map<string, MeetingListFacts>();
    for (const row of rows) {
      const event = row.event_id ? events.get(row.event_id) : undefined;
      const seriesKey = series && event ? eventSeriesKey(event) : null;
      const content = readMeetingContent(row.content);
      facts.set(row.id, {
        series_key: seriesKey,
        series_rule: seriesKey
          ? (events.get(seriesKey)?.recurrence_rule ?? null)
          : null,
        decision_count: content.decisions.length,
        action_item_count: content.action_items.length,
        recorded: row.has_transcript || recorded.has(row.id),
        gist: minutesGist(content.tldr),
        in_short: minutesInShort(content.tldr),
        decided: minutesDecided(content.decisions),
        event_type_id: event?.event_type_id ?? null,
        event_timing: event?.timing ?? null,
        event_start_date: event?.start_date ?? null,
        event_end_date: event?.end_date ?? null,
        started:
          row.status === 'posted' ||
          !isMeetingContentEmpty(content) ||
          recorded.has(row.id) ||
          withNotes.has(row.id),
        recording_by: recorders.get(row.id) ?? null,
      });
    }
    return facts;
  }

  /** Which of the drafts were recorded, have notes, and who records each now. */
  private async readDraftFacts(
    chapterId: string,
    drafts: readonly string[],
  ): Promise<DraftFactReads> {
    const [recorded, withNotes, recorders] = await Promise.all([
      this.meetingRepo.findRecordedIds(chapterId, drafts),
      this.meetingRepo.findWithNotesIds(chapterId, drafts),
      this.meetingRepo.findLiveRecorders(
        chapterId,
        drafts,
        new Date(Date.now() - LIVE_RECORDING_STALE_MS).toISOString(),
      ),
    ]);
    return { recorded, withNotes, recorders };
  }

  /**
   * The newest posted minutes the viewer may read for meetings held since
   * `since`, at most `limit`. The same read rule as `list`, over a read that
   * does not load the chapter's whole history (Ask's opening, #4700).
   */
  async listPostedSince(
    chapterId: string,
    viewerId: string,
    since: Date,
    limit: number,
  ): Promise<MeetingWithoutTranscript[]> {
    const rows = await this.meetingRepo.findPostedSince(
      chapterId,
      since.toISOString(),
      limit,
    );
    return this.readableRows(chapterId, viewerId, rows);
  }

  /**
   * The newest posted minutes of one type the viewer may read for meetings
   * held before `before`, at most `limit` read: the earlier minutes a draft
   * reads (#5477), by the same read rule as `list`.
   */
  async listPostedBefore(
    chapterId: string,
    viewerId: string,
    before: string,
    meetingType: MeetingType | null,
    limit: number,
  ): Promise<MeetingWithoutTranscript[]> {
    const rows = await this.meetingRepo.findPostedBefore(
      chapterId,
      before,
      meetingType,
      limit,
    );
    return this.readableRows(chapterId, viewerId, rows);
  }

  /**
   * Every posted set of minutes the viewer may read, newest meeting first, by
   * the same read rule as `list`, for a search that must not stop at the
   * list's {@link MEETING_LIST_LIMIT} (#9421).
   */
  async listAllPosted(
    chapterId: string,
    viewerId: string,
  ): Promise<MeetingWithoutTranscript[]> {
    const found = new Map<string, MeetingWithoutTranscript>();
    let before = '9999-12-31T00:00:00.000Z';
    for (;;) {
      const page = await this.meetingRepo.findPostedBefore(
        chapterId,
        before,
        null,
        MEETING_LIST_LIMIT,
      );
      const known = found.size;
      for (const row of page) found.set(row.id, row);
      if (page.length < MEETING_LIST_LIMIT || found.size === known) break;
      // Just after the last one's start, so another at that time isn't missed.
      const last = page[page.length - 1].event_start_time;
      before = new Date(Date.parse(last) + 1).toISOString();
    }
    return this.readableRows(chapterId, viewerId, [...found.values()]);
  }

  /**
   * Activity's Minutes reads (#5949). The meetings tables are read in one
   * round trip (#6061 step 2, `IMeetingRepository.readActivityMinutes`);
   * deciding which drafts the viewer may still read then reads their events
   * (`readableWithEvents`) when there are drafts. Their series facts are
   * served null, since Activity draws none:
   *
   * - `withMinutes`: of `endedEventIds`, the events that already have
   *   minutes, posted or a draft, whoever started them. Activity's Write
   *   minutes rows leave those out, so an officer is never asked to write
   *   minutes another officer's unreadable draft already holds. It says only
   *   that minutes exist, which New minutes already says ("Has minutes"),
   *   never what they hold.
   * - `noMinutes`: of `endedEventIds`, those marked "No minutes".
   * - `drafts`: the viewer's own unposted minutes they may still read, newest
   *   meeting first, at most `draftLimit`, with each one's list facts (the
   *   series ones null): a draft
   *   whose event no longer shows itself to its author is left out, as
   *   `readable` leaves it out of the Minutes list.
   * - `notes`: the viewer's own note-taker rows, when `notes` asks for them.
   */
  async activityReads(
    chapterId: string,
    viewerId: string,
    options: {
      endedEventIds: readonly string[];
      draftLimit: number;
      notes: boolean;
    },
  ): Promise<ActivityMinutesReads> {
    const read = await this.meetingRepo.readActivityMinutes(
      chapterId,
      viewerId,
      {
        ...options,
        liveSince: new Date(Date.now() - LIVE_RECORDING_STALE_MS).toISOString(),
      },
    );
    const { rows, events } = await this.readableWithEvents(
      chapterId,
      viewerId,
      read.drafts,
    );
    // Activity draws a draft's state, never its series, so no event is read
    // for it.
    const facts = await this.listFacts(
      chapterId,
      viewerId,
      rows.map(toMeetingSummary),
      events,
      {
        draftFacts: {
          recorded: new Set(read.recorded),
          withNotes: new Set(read.with_notes),
          recorders: new Map(
            read.live_recorders.map((row) => [row.meeting_id, row.user_id]),
          ),
        },
        series: false,
      },
    );
    return {
      withMinutes: new Set(read.with_minutes),
      noMinutes: new Set(read.no_minutes),
      drafts: { rows, facts },
      notes: read.notes,
    };
  }

  /** The rows of `rows` the viewer may read (`readable`), in their order. */
  private async readableRows<Row extends MeetingReadFacts>(
    chapterId: string,
    viewerId: string,
    rows: Row[],
  ): Promise<Row[]> {
    return (await this.readableWithEvents(chapterId, viewerId, rows)).rows;
  }

  /**
   * The events among `ids` the viewer may read, in `chunkIds` reads, so a
   * chapter's whole list never builds a URL PostgREST refuses (414).
   */
  private async visibleEvents(
    chapterId: string,
    viewerId: string,
    ids: readonly string[],
  ): Promise<Event[]> {
    const found: Event[] = [];
    for (const chunk of chunkIds([...new Set(ids)])) {
      found.push(
        ...(await this.events.findVisibleByIds(chunk, chapterId, viewerId)),
      );
    }
    return found;
  }

  /**
   * `readableRows`, with the events it read to decide: the ones the viewer
   * may see, which the Minutes list's facts reuse.
   */
  private async readableWithEvents<Row extends MeetingReadFacts>(
    chapterId: string,
    viewerId: string,
    rows: Row[],
  ): Promise<{ rows: Row[]; events: Map<string, Event> }> {
    if (rows.length === 0) return { rows: [], events: new Map() };
    const access = await this.access(chapterId, viewerId);
    // Only the events these rows point at, never the whole calendar: a
    // `meetings:edit` holder reads every row anyway.
    const pointedAt = access.canEditAny
      ? []
      : rows.flatMap((row) =>
          row.event_id &&
          (row.status === 'posted' || row.created_by === viewerId)
            ? [row.event_id]
            : [],
        );
    const [visible, listsPass] = await Promise.all([
      this.visibleEvents(chapterId, viewerId, pointedAt),
      this.listsPassFor(chapterId, viewerId, rows, access),
    ]);
    const events = new Map(visible.map((event) => [event.id, event]));
    return {
      rows: rows.filter((row) =>
        this.readable(row, viewerId, access, (id) => events.has(id), listsPass),
      ),
      events,
    };
  }

  /**
   * Whether `userId` may read these minutes. The one door other features use
   * (a suggestion pointing at minutes, the AI index later), so the rule lives
   * in one place. A missing or other-chapter id is `false`.
   */
  async canRead(
    chapterId: string,
    meetingId: string,
    userId: string,
  ): Promise<boolean> {
    const meeting = await this.meetingRepo.findById(chapterId, meetingId);
    if (!meeting) return false;
    const access = await this.access(chapterId, userId);
    return (
      (await this.readableEvent(chapterId, meeting, userId, access)) !== false
    );
  }

  /**
   * `canRead` for many meetings at once, by the same rule (`readable`): one
   * resolve of the member's permissions and one read of the events, however
   * many ids. For a caller with a list to filter, such as AI retrieval
   * (#720). Returns the ids the member may read.
   */
  async readableAmong(
    chapterId: string,
    userId: string,
    meetingIds: readonly string[],
  ): Promise<Set<string>> {
    const ids = [...new Set(meetingIds)];
    if (ids.length === 0) return new Set();
    const [access, found] = await Promise.all([
      this.access(chapterId, userId),
      Promise.all(ids.map((id) => this.meetingRepo.findById(chapterId, id))),
    ]);
    const rows = found.filter((row): row is Meeting => row !== null);
    const pointedAt = access.canEditAny
      ? []
      : rows.flatMap((row) => (row.event_id ? [row.event_id] : []));
    const [visible, listsPass] = await Promise.all([
      this.events.findVisibleByIds(pointedAt, chapterId, userId),
      this.listsPassFor(chapterId, userId, rows, access),
    ]);
    const visibleEventIds = new Set(visible.map((event) => event.id));
    return new Set(
      rows
        .filter((row) =>
          this.readable(
            row,
            userId,
            access,
            (id) => visibleEventIds.has(id),
            listsPass,
          ),
        )
        .map((row) => row.id),
    );
  }

  /**
   * Of `meetingIds`, the posted minutes `userId` may read, each with what
   * its Documents row shows (#5949). The rule is `readable`, as every other
   * door here, over one read of the rows and one of their events however
   * many ids; a draft is never in the answer, its author's included, because
   * only posted minutes are filed. A missing or other-chapter id is left out.
   */
  async readablePosted(
    chapterId: string,
    userId: string,
    meetingIds: readonly string[],
  ): Promise<Map<string, PostedMinutesFacts>> {
    const ids = [...new Set(meetingIds)];
    if (ids.length === 0) return new Map();
    // Read without transcripts: this runs on every Documents open.
    const found: MeetingSummary[] = [];
    for (const chunk of chunkIds(ids)) {
      found.push(
        ...(await this.meetingRepo.findPostedSummaries(chapterId, chunk)),
      );
    }
    const { rows } = await this.readableWithEvents(
      chapterId,
      userId,
      found.filter((row) => row.status === 'posted'),
    );
    return new Map(rows.map((row) => [row.id, postedMinutesFacts(row)]));
  }

  /**
   * Of `meetingIds`, the minutes every one of `viewers` may read, by the same
   * rule as `canRead` (`readable`), for members whose permissions and roles
   * the caller already holds. An id that names no minutes is not in the
   * answer. For a check made over a whole audience: who in a channel could
   * open what a Frapp Intelligence answer drew on, before it is posted there (#4713).
   */
  async readableByAll(
    chapterId: string,
    meetingIds: readonly string[],
    viewers: ReadonlyArray<
      EventViewer & { user_id: string; channel_access: ChannelAccessHolder }
    >,
  ): Promise<Set<string>> {
    const ids = [...new Set(meetingIds)];
    if (ids.length === 0) return new Set();
    const rows = (
      await Promise.all(
        ids.map((id) => this.meetingRepo.findById(chapterId, id)),
      )
    ).filter((row): row is Meeting => row !== null);
    const canEditAny = (viewer: EventViewer) =>
      editsMeetings(viewer.permissions);
    // An editor reads every minutes whatever its event; the event only has
    // to show itself to the rest.
    const rest = viewers.filter((viewer) => !canEditAny(viewer));
    const posted = rows.filter((row) => row.status === 'posted');
    const [visibleToRest, lists] = await Promise.all([
      this.events.visibleToAll(
        rows.flatMap((row) => (row.event_id ? [row.event_id] : [])),
        chapterId,
        rest,
      ),
      rest.length > 0 && posted.length > 0
        ? this.minutesLists(
            chapterId,
            posted.map((row) => row.id),
          )
        : null,
    ]);
    return new Set(
      rows
        .filter((row) =>
          viewers.every((viewer) =>
            this.readable(
              row,
              viewer.user_id,
              {
                canEditAny: canEditAny(viewer),
                canDelete: false,
                canRecord: false,
              },
              (eventId) => visibleToRest.has(eventId),
              lists
                ? (id) => lists.admits(id, viewer.channel_access)
                : EVERY_LIST_PASSES,
            ),
          ),
        )
        .map((row) => row.id),
    );
  }

  async get(
    chapterId: string,
    id: string,
    viewerId: string,
  ): Promise<MeetingView> {
    const meeting = await this.meetingRepo.findById(chapterId, id);
    if (!meeting) throw new NotFoundError('Minutes not found');
    const access = await this.access(chapterId, viewerId);
    const event = await this.readableEvent(
      chapterId,
      meeting,
      viewerId,
      access,
    );
    // The same 404 as a missing id, so a reader the event leaves out can't
    // learn that an Exec meeting has minutes.
    if (event === false) throw new NotFoundError('Minutes not found');
    return this.view(chapterId, meeting, event, viewerId, access);
  }

  /**
   * The card posted minutes make in a channel (#7285): the meeting's name,
   * day and type, and where it opens, for `ChatCardService.sendMinutesCard`.
   * Only posted minutes the sender may read: a draft, a missing id and
   * minutes the sender's event leaves out are all the same 404 as `get`'s,
   * so a send can't learn that an Exec meeting has minutes.
   */
  async channelCardFor(
    chapterId: string,
    id: string,
    senderId: string,
  ): Promise<Omit<MinutesCardPayload, 'content_is_label'>> {
    const meeting = await this.meetingRepo.findById(chapterId, id);
    if (!meeting || meeting.status !== 'posted') {
      throw new NotFoundError('Minutes not found');
    }
    const access = await this.access(chapterId, senderId);
    if (
      (await this.readableEvent(chapterId, meeting, senderId, access)) === false
    ) {
      throw new NotFoundError('Minutes not found');
    }
    return {
      meeting_id: meeting.id,
      event_id: meeting.event_id,
      title: meeting.event_name,
      starts_at: meeting.event_start_time,
      meeting_type: meeting.meeting_type,
      other_label: meeting.other_label,
    };
  }

  /** Whether the event has minutes at all, a draft or posted, whoever's. */
  async hasMinutesFor(chapterId: string, eventId: string): Promise<boolean> {
    return (await this.meetingRepo.findByEvent(chapterId, eventId)) !== null;
  }

  async start(
    chapterId: string,
    userId: string,
    input: StartMeetingInput,
  ): Promise<MeetingView> {
    const meetingType = this.meetingTypeOf(input.meeting_type);
    const otherLabel = otherLabelFor(meetingType, input.other_label);
    if (input.event_id && input.new_event) {
      throw new InvalidInputError(
        'Send the meeting’s event_id, or new_event to make one, but not both.',
      );
    }
    if (!input.event_id && !input.new_event) {
      return this.startUnlinked(chapterId, userId, meetingType, otherLabel);
    }

    let event: Event;
    if (input.event_id) {
      // The viewer's read rule: an officer can't start minutes for an event
      // they can't see.
      event = await this.events.findById(input.event_id, chapterId, userId);
      const existing = await this.meetingRepo.findByEvent(chapterId, event.id);
      if (existing) throw this.alreadyStarted();
    } else {
      event = await this.createEventFor(chapterId, userId, input.new_event!);
    }

    // An event's notes field is where officers wrote minutes before this
    // existed (`events.md` § Event Creation). Starting minutes carries them in,
    // so nothing is typed twice; the event keeps its notes.
    const content: MeetingContent = {
      ...EMPTY_MEETING_CONTENT,
      summary: (event.notes ?? '').slice(0, MEETING_TEXT_MAX_LENGTH),
    };
    const created = await this.meetingRepo.create({
      chapter_id: chapterId,
      event_id: event.id,
      event_name: event.name,
      event_start_time: event.start_time,
      meeting_type: meetingType,
      other_label: otherLabel,
      status: 'draft',
      content: { ...content },
      created_by: userId,
      updated_by: userId,
    });
    if (!created) {
      // Another officer started the same meeting's minutes a moment ago.
      const existing = await this.meetingRepo.findByEvent(chapterId, event.id);
      if (existing) throw this.alreadyStarted();
      throw new ConflictError('These minutes changed. Reload them.');
    }
    return this.view(
      chapterId,
      created,
      event,
      userId,
      await this.access(chapterId, userId),
    );
  }

  /**
   * Minutes with no meeting yet (Paul, 2026-11-20: "record minutes for no
   * meeting and then link them to a meeting afterwards"): a draft dated now,
   * its author's alone, until Link a meeting gives it an event and with it
   * an audience. It can't be posted before then (`post`).
   */
  private async startUnlinked(
    chapterId: string,
    userId: string,
    meetingType: MeetingType,
    otherLabel: string | null,
  ): Promise<MeetingView> {
    const created = await this.meetingRepo.create({
      chapter_id: chapterId,
      event_id: null,
      event_name: MINUTES_WITHOUT_MEETING_NAME,
      event_start_time: new Date().toISOString(),
      meeting_type: meetingType,
      other_label: otherLabel,
      status: 'draft',
      content: { ...EMPTY_MEETING_CONTENT },
      created_by: userId,
      updated_by: userId,
    });
    if (!created) {
      throw new ConflictError('These minutes changed. Reload them.');
    }
    return this.view(
      chapterId,
      created,
      null,
      userId,
      await this.access(chapterId, userId),
    );
  }

  async update(
    chapterId: string,
    id: string,
    userId: string,
    input: UpdateMeetingInput,
  ): Promise<MeetingView> {
    const { meeting, access } = await this.editable(chapterId, id, userId);
    const write: MeetingWrite = { updated_by: userId };
    if (input.meeting_type !== undefined) {
      write.meeting_type = this.meetingTypeOf(input.meeting_type);
    }
    const type = write.meeting_type ?? meeting.meeting_type;
    if (input.other_label !== undefined || write.meeting_type !== undefined) {
      write.other_label = otherLabelFor(
        type,
        input.other_label !== undefined
          ? input.other_label
          : meeting.other_label,
      );
    }
    const event = await this.liveEvent(chapterId, meeting);
    if (input.content) {
      await this.assertOwnersAreMembers(chapterId, input.content);
      const stored = readMeetingContent(meeting.content);
      const patch = pickContent(input.content);
      if (patch.action_items !== undefined) {
        patch.action_items = checkedActionItemWho(
          keepActionItemTell(
            keepActionItemWho(
              keepActionItemDetails(patch.action_items, stored.action_items),
              stored.action_items,
            ),
            stored.action_items,
          ),
        );
      }
      if (patch.tabled !== undefined) {
        patch.tabled = await this.tabledFromChapter(
          chapterId,
          keepTabledOrigins(patch.tabled, stored.tabled),
          stored,
        );
      }
      // What the agenda marked Tabled stays on the list (#6478): a save or
      // a draft that left one out gets it back. Only until the minutes are
      // posted: from then on they say what they said when posted.
      const merged = { ...stored, ...patch };
      write.content =
        meeting.status === 'posted' ? merged : withEventTabled(merged, event);
    }
    if (event) {
      write.event_name = event.name;
      write.event_start_time = event.start_time;
    }
    if (input.readers_added !== undefined) {
      // A draft's alone (#7890): once posted, its Documents row holds who it
      // adds, changed there under the folder's own rule (Can manage), so
      // one list is never kept in two places.
      if (meeting.status === 'posted') {
        throw new ConflictError({
          code: 'meeting.readers_on_row',
          message:
            'These minutes are posted. Change who reads them from Documents.',
        });
      }
      write.readers_added = await this.checkedReadersAdded(
        chapterId,
        userId,
        input.readers_added,
      );
    }
    const saved = await this.meetingRepo.update(
      chapterId,
      id,
      input.expected_updated_at,
      write,
    );
    if (!saved) throw this.stale();
    if (saved.status === 'posted' && write.content) {
      await this.tellPostedListeners(saved, {
        reason: 'edited',
        actorId: userId,
      });
    }
    return this.view(chapterId, saved, event, userId, access);
  }

  /**
   * Posts a draft: from now on the event's audience reads it, and each of
   * them is told once. Posting minutes that are already posted changes
   * nothing and tells nobody again. With `tasks`, the action items that name
   * someone become tasks as they post (#6449): the listeners are told, and
   * `MeetingTaskSuggestionsService` makes them under the poster's own
   * permission. With `messages`, the items that only tell someone are sent
   * first, from the poster (`MinutesMessagesService`).
   */
  async post(
    chapterId: string,
    id: string,
    userId: string,
    expectedUpdatedAt: string,
    options: {
      tasks?: { enabledModules: EnabledModules };
      messages?: true;
    } = {},
  ): Promise<MeetingView> {
    const { meeting, access } = await this.editable(chapterId, id, userId);
    const event = await this.liveEvent(chapterId, meeting);
    if (meeting.status === 'posted') {
      return this.view(chapterId, meeting, event, userId, access);
    }
    if (!event) {
      // The event is what says who reads posted minutes (§ Who can read
      // minutes): minutes with none are linked to a meeting first.
      throw new ConflictError({
        code: 'meeting.no_event',
        message: 'Link these minutes to a meeting before posting them.',
      });
    }
    // Before the post: posting deletes the recording's row, and with it who
    // it still owes a notice. The link is closed to Undo on the poster's own
    // version first, so a post refused as stale tells nobody, and nobody is
    // told of a link that can still be undone.
    let expected = expectedUpdatedAt;
    if (meeting.event_linked_at) {
      const settled = await this.meetingRepo.update(chapterId, id, expected, {
        event_link_undo: null,
      });
      if (!settled) throw this.stale();
      await this.tellLinkedListeners(settled);
      expected = settled.updated_at;
    }
    const saved = await this.meetingRepo.update(chapterId, id, expected, {
      status: 'posted',
      event_linked_at: null,
      event_link_undo: null,
      posted_at: new Date().toISOString(),
      posted_by: userId,
      updated_by: userId,
      // Posted with what the agenda marked Tabled since the last save
      // (#6478), so every reader of the stored minutes finds it. After
      // this the agenda's marks no longer change them.
      content: withEventTabled(readMeetingContent(meeting.content), event),
      ...(event
        ? { event_name: event.name, event_start_time: event.start_time }
        : {}),
    });
    if (!saved) throw this.stale();
    // Before the audience is told: a listener never fails the post, and a
    // post that failed after this point is not run again on the retry.
    await this.tellPostedListeners(saved, {
      reason: 'posted',
      actorId: userId,
      ...(options.tasks ? { tasks: options.tasks } : {}),
      ...(options.messages ? { messages: true as const } : {}),
    });
    if (event) await this.notifyAudience(chapterId, saved, event, userId);
    return this.view(chapterId, saved, event, userId, access);
  }

  /**
   * Deletes minutes with everything that goes with them. Whoever deleted
   * them can bring them back for a while (`restore`); their stored files go
   * after that (`settleDeleted`).
   */
  async delete(chapterId: string, id: string, userId: string): Promise<void> {
    const meeting = await this.meetingRepo.findById(chapterId, id);
    if (!meeting) return;
    const access = await this.access(chapterId, userId);
    if (!access.canDelete) {
      // Anyone who can't read the minutes gets the 404 a missing id does,
      // the author too once the event no longer shows itself to them.
      if (
        (await this.readableEvent(chapterId, meeting, userId, access)) === false
      ) {
        throw new NotFoundError('Minutes not found');
      }
      const ownDraft =
        meeting.status === 'draft' && meeting.created_by === userId;
      if (!ownDraft) {
        throw new NotAllowedError(
          'Only someone who can delete minutes can delete these.',
        );
      }
    }
    await this.meetingRepo.delete(chapterId, id, userId);
  }

  /**
   * Undo for `delete`: the minutes go back as they were, with everything
   * that went with them. Only for whoever deleted them, and only just after.
   */
  async restore(
    chapterId: string,
    id: string,
    userId: string,
    now: Date = new Date(),
  ): Promise<void> {
    const outcome = await this.meetingRepo.restoreDeleted(
      chapterId,
      id,
      userId,
      new Date(now.getTime() - MINUTES_DELETE_UNDO_MS).toISOString(),
    );
    // Someone started minutes for the meeting since: it has one set.
    if (outcome === 'event_taken') throw this.alreadyStarted();
    if (outcome === 'restored') return;
    // Undo sent again after a lost answer finds them back already.
    if (await this.canRead(chapterId, id, userId)) return;
    throw new ConflictError({
      code: 'meeting.delete_settled',
      message: 'It’s too late to bring these minutes back.',
    });
  }

  /**
   * Ends Undo for minutes deleted a while ago, then clears what the database
   * couldn't take with them. What a listener fails to clear stays on the list
   * for the next sweep.
   */
  async settleDeleted(now: Date = new Date()): Promise<void> {
    const settled = await this.meetingRepo.settleDeletedBefore(
      new Date(now.getTime() - MINUTES_DELETE_UNDO_MS).toISOString(),
    );
    for (const { chapter_id, meeting_id } of settled) {
      if (await this.tellDeletedListeners(chapter_id, meeting_id)) {
        await this.meetingRepo.dropDeleted(chapter_id, meeting_id);
      }
    }
  }

  async getTemplate(chapterId: string): Promise<MeetingSectionKey[]> {
    const row = await this.meetingRepo.findTemplate(chapterId);
    return normalizeMeetingSections(row?.sections);
  }

  async setTemplate(
    chapterId: string,
    userId: string,
    sections: readonly string[],
  ): Promise<MeetingSectionKey[]> {
    const normalized = normalizeMeetingSections(sections);
    const row = await this.meetingRepo.upsertTemplate(
      chapterId,
      normalized,
      userId,
    );
    return normalizeMeetingSections(row.sections);
  }

  /**
   * Who can read these minutes once posted, or now (#7889): the count is the
   * read rule itself run over the chapter's members (`readersAmongMembers`'s
   * rule), so the number a secretary sees before posting is the number who
   * can open them. Each group the picker shows says how it stands: on the
   * folder's list, always kept there for the caller's rank, added for this
   * set, invited but left out by the folder, or not invited at all. For
   * whoever may read the minutes (a draft: its author and `meetings:edit`).
   */
  async readers(
    chapterId: string,
    id: string,
    viewerId: string,
  ): Promise<MinutesReaders> {
    const meeting = await this.meetingRepo.findById(chapterId, id);
    if (!meeting) throw new NotFoundError('Minutes not found');
    const access = await this.access(chapterId, viewerId);
    if (
      (await this.readableEvent(chapterId, meeting, viewerId, access)) === false
    ) {
      throw new NotFoundError('Minutes not found');
    }
    const event = await this.liveEvent(chapterId, meeting);
    const [members, rank, folders, rows] = await Promise.all([
      this.rbac.getChapterMemberAccess(chapterId, true),
      this.rbac.getRankContext(chapterId, viewerId),
      this.folders.findByChapter(chapterId),
      this.documents.findMinutesLists(chapterId, [meeting.id]),
    ]);
    const row = rows[0] ?? null;
    const folder = row
      ? (folders.find((f) => f.name === row.folder) ?? null)
      : minutesFolderFor(folders, event);
    // A chapter with no Minutes folder yet gets one closed to Actives and
    // the top tier when the first minutes are filed (`closed_document_list`).
    // Filed: the row's folder, as the read rule reads it (a name no folder
    // holds is open). Not filed yet: where `file_minutes_document` will put
    // them; with no Minutes folder yet, the closed one it will make.
    const folderList = row
      ? (folder?.who_can_see ?? null)
      : folder
        ? folder.who_can_see
        : closedList(rank.roles, rank.tiers);
    const added = row ? row.also_seen_by : meeting.readers_added;
    const lists = {
      who_can_see: row?.who_can_see ?? null,
      also_seen_by: added,
    };
    const invited = event
      ? members.filter((member) =>
          isInvited(event, member.role_ids, member.user_id),
        )
      : [];
    // The read rule over the roster (`readable`): every `*` and
    // `meetings:edit` holder; and whoever the event shows itself to (its
    // invite, or `events:update`, which sees every event) who passes the
    // lists. With the event gone, only the first.
    const seesEvent = (member: ChapterMemberAccess) =>
      event !== null &&
      (member.permissions.has(SystemPermissions.EVENTS_UPDATE) ||
        isInvited(event, member.role_ids, member.user_id));
    const admitted = (member: ChapterMemberAccess) =>
      documentListsAdmit(lists, folderList, member.channel_access);
    const reads = (member: ChapterMemberAccess) =>
      editsMeetings(member.permissions) ||
      (seesEvent(member) && admitted(member));
    const readers = members.filter(reads);
    const kept = new Set(tiersAFolderKeeps(rank.reach, rank.tiers));
    const onFolder = new Set(folderList ?? []);
    const addedSet = new Set(added ?? []);
    const named = new Map<string, string>();
    for (const tier of rank.tiers) {
      named.set(channelAccessEntry('tier', tier.id), tier.name);
    }
    for (const role of rank.roles) {
      named.set(channelAccessEntry('role', role.id), role.name);
    }
    const baseRoles = rank.roles
      .filter((role) =>
        (BASE_ROLE_SYSTEM_KEYS as readonly unknown[]).includes(role.system_key),
      )
      .map((role) => channelAccessEntry('role', role.id));
    const entries = [
      ...new Set([...(folderList ?? []), ...(added ?? []), ...baseRoles]),
    ];
    const holding = (entry: string, among: readonly ChapterMemberAccess[]) =>
      among.filter((member) => member.channel_access.entries.has(entry)).length;
    const groups: MinutesReaderGroup[] = entries.map((entry) => {
      const invitedCount = holding(entry, invited);
      let state: MinutesReaderGroup['state'];
      if (onFolder.has(entry)) {
        state = kept.has(entry) ? 'always' : 'on_folder';
      } else if (addedSet.has(entry)) {
        state = 'added';
      } else {
        state = invitedCount > 0 ? 'invited_off' : 'not_invited';
      }
      return {
        entry,
        label: named.get(entry) ?? null,
        count: invitedCount,
        state,
      };
    });
    return {
      folder: folder ? { id: folder.id, name: folder.name } : null,
      folder_open_to_everyone: folder !== null && folder.who_can_see === null,
      readers_added: added,
      groups,
      total: readers.length,
      leaves_out: members.some((member) => admitted(member) && !reads(member)),
    };
  }

  /**
   * A draft's added readers as stored (#7890): this chapter's roles and
   * tiers only (groups are being removed, Paul 2026-11-30), sorted, and
   * `null` for none.
   */
  private async checkedReadersAdded(
    chapterId: string,
    userId: string,
    list: readonly string[] | null,
  ): Promise<string[] | null> {
    if (list === null || list.length === 0) return null;
    const normalized = normalizeChannelAccessList(
      list.map((entry) => entry.toLowerCase()),
    );
    if (normalized === null || normalized.length === 0) return null;
    const { roles, tiers } = await this.rbac.getRankContext(chapterId, userId);
    const known = new Set([
      ...roles.map((role) => channelAccessEntry('role', role.id)),
      ...tiers.map((tier) => channelAccessEntry('tier', tier.id)),
    ]);
    const unknown = normalized.filter((entry) => !known.has(entry));
    if (unknown.length > 0) {
      throw new InvalidInputError(
        'Readers can be added by role or tier of this chapter only',
      );
    }
    return normalized;
  }

  // ── Reading rules ─────────────────────────────────────────────────────────

  /** The viewer's meetings permissions, from one resolve of their set. */
  private async access(
    chapterId: string,
    userId: string,
  ): Promise<ViewerAccess> {
    const held = new Set(
      await this.rbac.getEffectivePermissions(chapterId, userId),
    );
    const has = (permission: string) => held.has('*') || held.has(permission);
    return {
      canEditAny: has(SystemPermissions.MEETINGS_EDIT),
      canDelete: has(SystemPermissions.MEETINGS_DELETE),
      canRecord: has(SystemPermissions.MEETINGS_RECORD),
    };
  }

  private readable(
    meeting: MeetingReadFacts,
    viewerId: string,
    access: ViewerAccess,
    eventVisible: (eventId: string) => boolean,
    listsPass: ListsPass,
  ): boolean {
    if (access.canEditAny) return true;
    // A draft with no meeting is its author's until it is linked to one:
    // minutes started with no meeting (Paul, 2026-11-20), or a draft whose
    // event was deleted.
    if (!meeting.event_id) {
      return meeting.status === 'draft' && meeting.created_by === viewerId;
    }
    // Posted minutes whose event is gone are for `meetings:edit` holders
    // alone.
    if (!eventVisible(meeting.event_id)) return false;
    // A draft is its author's until it is posted; the author still has to be
    // someone the event shows itself to. Posted minutes are read by those the
    // event invites who also pass their folder's lists (#7889).
    if (meeting.status === 'posted') return listsPass(meeting.id);
    return meeting.created_by === viewerId;
  }

  /**
   * The lists half of the rule for `viewerId` over `rows` (#7889): read only
   * for posted minutes with an event, never for a `meetings:edit` holder, and
   * the viewer's entries only when some list is in play.
   */
  private async listsPassFor(
    chapterId: string,
    viewerId: string,
    rows: readonly MeetingReadFacts[],
    access: ViewerAccess,
  ): Promise<ListsPass> {
    if (access.canEditAny) return EVERY_LIST_PASSES;
    const posted = rows.flatMap((row) =>
      row.status === 'posted' && row.event_id ? [row.id] : [],
    );
    if (posted.length === 0) return EVERY_LIST_PASSES;
    const lists = await this.minutesLists(chapterId, posted);
    const member = await this.memberRepo.findByUserAndChapter(
      viewerId,
      chapterId,
    );
    const holder = await this.rbac.getChannelAccessHolder(
      chapterId,
      member,
      lists.inPlay.groups,
    );
    return (id) => lists.admits(id, holder);
  }

  /**
   * The lists of the rows that file `meetingIds` (#7889), and the folders
   * they sit in, in two reads however many ids. Minutes not filed yet are
   * judged as filed in the chapter's Minutes folder (`minutesListsAdmit`).
   */
  private async minutesLists(
    chapterId: string,
    meetingIds: readonly string[],
  ): Promise<MinutesLists> {
    const [rows, folders] = await Promise.all([
      this.documents.findMinutesLists(chapterId, meetingIds),
      this.folders.findByChapter(chapterId),
    ]);
    return minutesListsFrom(rows, folders);
  }

  /**
   * The meeting's event as the viewer may read it: the event, `null` when
   * the event is gone but the viewer may still read the minutes, or `false`
   * when the viewer may not read them at all.
   */
  private async readableEvent(
    chapterId: string,
    meeting: Meeting,
    viewerId: string,
    access: ViewerAccess,
  ): Promise<Event | null | false> {
    const event = meeting.event_id
      ? await this.events
          .findById(meeting.event_id, chapterId, viewerId)
          .catch((error: unknown) => {
            if (error instanceof NotFoundError) return null;
            throw error;
          })
      : null;
    const visible = event !== null;
    const listsPass = visible
      ? await this.listsPassFor(chapterId, viewerId, [meeting], access)
      : EVERY_LIST_PASSES;
    if (!this.readable(meeting, viewerId, access, () => visible, listsPass)) {
      return false;
    }
    // A `meetings:edit` holder the event leaves out still reads the minutes,
    // but gets the event through the unscoped read for its name and time.
    if (event) return event;
    return meeting.event_id ? this.liveEvent(chapterId, meeting) : null;
  }

  /** The event row itself, with no viewer rule; `null` when it is gone. */
  private async liveEvent(
    chapterId: string,
    meeting: Meeting,
  ): Promise<Event | null> {
    if (!meeting.event_id) return null;
    return this.events
      .findById(meeting.event_id, chapterId)
      .catch((error: unknown) => {
        if (error instanceof NotFoundError) return null;
        throw error;
      });
  }

  /**
   * The row, when `userId` may change it; the right refusal otherwise. The
   * author must still be able to read it: an author the event no longer
   * invites, or whose minutes lost their event, gets the 404 any other
   * reader does (§ Who can read minutes).
   */
  private async editable(
    chapterId: string,
    id: string,
    userId: string,
  ): Promise<{ meeting: Meeting; access: ViewerAccess }> {
    const meeting = await this.meetingRepo.findById(chapterId, id);
    if (!meeting) throw new NotFoundError('Minutes not found');
    const access = await this.access(chapterId, userId);
    if (access.canEditAny) return { meeting, access };
    if (
      (await this.readableEvent(chapterId, meeting, userId, access)) === false
    ) {
      throw new NotFoundError('Minutes not found');
    }
    if (meeting.created_by === userId) return { meeting, access };
    throw new NotAllowedError(
      'Only the officer who started these minutes, or someone who can edit any minutes, can change them.',
    );
  }

  /**
   * What note-taking needs to know about one set of minutes (#4935,
   * `meetings.md` § Several note-takers): the row, whether `userId` may
   * edit it (its author or a `meetings:edit` holder), whether its event
   * shows itself to them, and whether they hold `meetings:record` and
   * `meetings:edit`. A missing id is a 404. A note-taker reads none of the
   * minutes themselves: a draft stays its author's.
   */
  async noteTakingView(
    chapterId: string,
    id: string,
    userId: string,
  ): Promise<{
    meeting: Meeting;
    canEdit: boolean;
    eventVisible: boolean;
    canRecord: boolean;
  }> {
    const meeting = await this.meetingRepo.findById(chapterId, id);
    if (!meeting) throw new NotFoundError('Minutes not found');
    const held = new Set(
      await this.rbac.getEffectivePermissions(chapterId, userId),
    );
    const has = (permission: string) => held.has('*') || held.has(permission);
    const access: ViewerAccess = {
      canEditAny: has(SystemPermissions.MEETINGS_EDIT),
      canDelete: has(SystemPermissions.MEETINGS_DELETE),
      canRecord: has(SystemPermissions.MEETINGS_RECORD),
    };
    const eventVisible = await this.eventShowsTo(chapterId, meeting, userId);
    // The author of a draft with no meeting yet edits it too (§ Who can
    // read minutes), as `readable` lets them read it.
    const ownUnlinkedDraft = !meeting.event_id && meeting.status === 'draft';
    const canEdit =
      access.canEditAny ||
      (meeting.created_by === userId && (eventVisible || ownUnlinkedDraft));
    return {
      meeting,
      canEdit,
      eventVisible,
      canRecord: access.canRecord,
    };
  }

  /** Whether the minutes' event shows itself to `userId` (false when gone). */
  async eventShowsTo(
    chapterId: string,
    meeting: Meeting,
    userId: string,
  ): Promise<boolean> {
    if (!meeting.event_id) return false;
    const event = await this.events
      .findById(meeting.event_id, chapterId, userId)
      .catch((error: unknown) => {
        if (error instanceof NotFoundError) return null;
        throw error;
      });
    return event !== null;
  }

  /**
   * The unposted minutes with an event whose events show themselves to
   * `userId`, for note-taking (#4935): one event's, or the ones named by id
   * (the caller's note rows), plus, with `everyDraft`, the chapter's newest
   * `MEETING_LIST_LIMIT` drafts. Named drafts are read by id, so one stays
   * listed however many newer meetings the chapter has (#6434). Who may take
   * notes on which is `MeetingNotesService`'s rule.
   */
  async draftsVisibleTo(
    chapterId: string,
    userId: string,
    scope: DraftScope,
  ): Promise<Meeting[]> {
    let rows: Meeting[];
    if ('eventId' in scope) {
      const row = await this.meetingRepo.findByEvent(chapterId, scope.eventId);
      rows = row ? [row] : [];
    } else {
      const [named, every] = await Promise.all([
        this.meetingRepo.findByIds(chapterId, scope.meetingIds),
        scope.everyDraft
          ? this.meetingRepo.findDrafts(chapterId, MEETING_LIST_LIMIT)
          : Promise.resolve([]),
      ]);
      // Newest meeting first, then newest minutes, as the chapter's list reads.
      rows = [
        ...new Map([...every, ...named].map((row) => [row.id, row])).values(),
      ].sort(
        (a, b) =>
          Date.parse(b.event_start_time) - Date.parse(a.event_start_time) ||
          Date.parse(b.created_at) - Date.parse(a.created_at),
      );
    }
    rows = rows.filter((row) => row.status === 'draft' && row.event_id);
    if (rows.length === 0) return [];
    const visible = new Set(
      (
        await this.events.findVisibleByIds(
          [...new Set(rows.map((row) => row.event_id!))],
          chapterId,
          userId,
        )
      ).map((event) => event.id),
    );
    return rows.filter((row) => visible.has(row.event_id!));
  }

  /**
   * The recording phone says it is recording these minutes (Paul,
   * 2026-11-20: "Winston Hewitt is recording"): on start and every minute
   * after. Whoever may upload the recording may say so (`editableBy`).
   */
  async markLiveRecording(
    chapterId: string,
    id: string,
    userId: string,
    /** The phone's beats keep coming while it records (#8045 step 4). */
    watched = false,
  ): Promise<void> {
    const { meeting } = await this.editable(chapterId, id, userId);
    if (meeting.status !== 'draft') return;
    await this.meetingRepo.markLiveRecording(
      chapterId,
      id,
      userId,
      new Date().toISOString(),
      watched,
    );
  }

  /**
   * The meetings being recorded right now whose events the viewer can see,
   * for anyone the meeting invites (the event's Minutes row on web and
   * phone): who, since when, and which event. A recording is announced to
   * the room before it starts (§ Recording notice), so saying who is
   * recording shows nothing of the draft itself, which stays its author's.
   * Minutes with no meeting have no audience and are left out.
   */
  async liveRecordingsVisibleTo(
    chapterId: string,
    viewerId: string,
  ): Promise<
    {
      meeting_id: string;
      event_id: string;
      user_id: string;
      started_at: string;
    }[]
  > {
    const live = await this.meetingRepo.findLiveRecordings(
      chapterId,
      new Date(Date.now() - LIVE_RECORDING_STALE_MS).toISOString(),
    );
    if (live.length === 0) return [];
    const meetings = (
      await this.meetingRepo.findByIds(
        chapterId,
        live.map((row) => row.meeting_id),
      )
    ).filter(
      (row): row is Meeting =>
        row !== null && row.status === 'draft' && row.event_id !== null,
    );
    const visible = new Set(
      (
        await this.visibleEvents(
          chapterId,
          viewerId,
          meetings.map((row) => row.event_id!),
        )
      ).map((event) => event.id),
    );
    const eventOf = new Map(meetings.map((row) => [row.id, row.event_id!]));
    return live.flatMap((row) => {
      const eventId = eventOf.get(row.meeting_id);
      return eventId && visible.has(eventId)
        ? [
            {
              meeting_id: row.meeting_id,
              event_id: eventId,
              user_id: row.user_id,
              started_at: row.started_at,
            },
          ]
        : [];
    });
  }

  /** The phone stopped recording, or never started: nobody is, by it. */
  async clearLiveRecording(
    chapterId: string,
    id: string,
    userId: string,
  ): Promise<void> {
    await this.meetingRepo.clearLiveRecording(chapterId, id, userId);
  }

  /**
   * Links minutes that have no event to one (`meetings.md` § Linking a
   * meeting later): minutes started with no meeting, or whose event was
   * deleted. Whoever may edit them links them: the author of a draft, or a
   * `meetings:edit` holder. The event must not have minutes of its own;
   * `new_event` makes the same quiet event starting minutes does. What it
   * wrote over is kept for `unlinkEvent`, and nobody is told until that has
   * passed (`settleLinks`).
   */
  async linkEvent(
    chapterId: string,
    id: string,
    userId: string,
    input: { event_id?: string; new_event?: StartMeetingInput['new_event'] },
  ): Promise<MeetingView> {
    const { meeting, access } = await this.editable(chapterId, id, userId);
    if (meeting.event_id && (await this.liveEvent(chapterId, meeting))) {
      throw new ConflictError({
        code: 'meeting.event_linked',
        message: 'These minutes already have their event.',
      });
    }
    if (!input.event_id === !input.new_event) {
      throw new InvalidInputError(
        'Send the meeting’s event_id, or new_event to make one, but not both.',
      );
    }
    let event: Event;
    if (input.event_id) {
      event = await this.events.findById(input.event_id, chapterId, userId);
      const existing = await this.meetingRepo.findByEvent(chapterId, event.id);
      if (existing) throw this.alreadyStarted();
    } else {
      event = await this.createEventFor(chapterId, userId, input.new_event!);
      if (
        !access.canEditAny &&
        (await this.visibleEvents(chapterId, userId, [event.id])).length === 0
      ) {
        await this.events.delete(event.id, chapterId);
        throw new ConflictError({
          code: 'meeting.link_leaves_you_out',
          message:
            'That meeting wouldn’t invite you, so you’d lose these minutes. Invite one of your own roles.',
        });
      }
    }
    // Minutes started with no meeting are filed as Other, unnamed: the
    // meeting they join says what they are, as starting on it would.
    const typed = meeting.meeting_type !== 'other' || !!meeting.other_label;
    let saved: Meeting | null;
    try {
      saved = await this.meetingRepo.update(chapterId, id, meeting.updated_at, {
        event_id: event.id,
        event_name: event.name,
        event_start_time: event.start_time,
        ...(typed ? {} : { meeting_type: guessMeetingType(event.name) }),
        event_linked_at: new Date().toISOString(),
        event_link_undo: {
          event_name: meeting.event_name,
          event_start_time: meeting.event_start_time,
          meeting_type: typed ? null : meeting.meeting_type,
          made_event: !!input.new_event,
          linked_by: userId,
        },
        updated_by: userId,
      });
    } catch (error) {
      // Someone started or linked minutes on that event a moment ago: the
      // one-minutes-per-event index refused this.
      if (
        error instanceof SupabaseQueryError &&
        error.code === PG_UNIQUE_VIOLATION
      ) {
        if (input.new_event) await this.events.delete(event.id, chapterId);
        throw this.alreadyStarted();
      }
      throw error;
    }
    if (!saved) {
      // The minutes changed meanwhile; an event made for this link goes, so
      // trying again doesn't leave a second one behind.
      if (input.new_event) await this.events.delete(event.id, chapterId);
      throw this.stale();
    }
    return this.view(chapterId, saved, event, userId, access);
  }

  /**
   * Undo for `linkEvent`: the minutes go back to no meeting, with the name,
   * start and type they had, and an event the link made is taken off the
   * calendar. Only just after linking, and never once posted. What was
   * written in the minutes since stays.
   */
  async unlinkEvent(
    chapterId: string,
    id: string,
    userId: string,
  ): Promise<MeetingView> {
    const meeting = await this.meetingRepo.findById(chapterId, id);
    if (!meeting) throw new NotFoundError('Minutes not found');
    const access = await this.access(chapterId, userId);
    const undo = meeting.event_link_undo;
    const eventId = meeting.event_id;
    // Their author takes back only a link they made: an editor's may be to a
    // meeting the author isn't invited to, and undoing it would show them
    // what was written since. Not `editable`, so an author whose own link
    // hid the minutes from them can still get them back.
    const theirs =
      meeting.created_by === userId && (!undo || undo.linked_by === userId);
    if (!access.canEditAny && !theirs) {
      throw new NotFoundError('Minutes not found');
    }
    if (!undo || !eventId || linkSettled(meeting)) {
      throw new ConflictError({
        code: 'meeting.link_settled',
        message: 'It’s too late to undo this link.',
      });
    }
    const saved = await this.meetingRepo.update(
      chapterId,
      id,
      meeting.updated_at,
      {
        event_id: null,
        event_name: undo.event_name,
        event_start_time: undo.event_start_time,
        // A type picked before the link, or since, is the writer's own.
        ...(undo.meeting_type &&
        meeting.meeting_type === guessMeetingType(meeting.event_name)
          ? { meeting_type: undo.meeting_type }
          : {}),
        event_linked_at: null,
        event_link_undo: null,
        updated_by: userId,
      },
    );
    if (!saved) throw this.stale();
    if (undo.made_event) {
      try {
        await this.events.delete(eventId, chapterId);
      } catch (error) {
        // The event is still on the calendar, so the link goes back with it:
        // Undo says it failed, and pressing it again can still work.
        await this.meetingRepo.update(chapterId, id, saved.updated_at, {
          event_id: eventId,
          event_name: meeting.event_name,
          event_start_time: meeting.event_start_time,
          meeting_type: meeting.meeting_type,
          event_linked_at: meeting.event_linked_at,
          event_link_undo: undo,
        });
        throw error;
      }
    }
    return this.view(chapterId, saved, null, userId, access);
  }

  /**
   * Tells the linked listeners about links whose Undo has passed. Looks back
   * a day, so a link is still found after an outage; the listeners are safe
   * to run again for one already told.
   */
  async settleLinks(now: Date = new Date()): Promise<void> {
    const linked = await this.meetingRepo.findLinkedBetween(
      new Date(now.getTime() - LINK_SETTLE_LOOKBACK_MS).toISOString(),
      new Date(now.getTime() - MINUTES_LINK_UNDO_MS).toISOString(),
    );
    for (const meeting of linked) await this.tellLinkedListeners(meeting);
  }

  private async tellLinkedListeners(meeting: Meeting): Promise<void> {
    for (const listener of this.linkedListeners) {
      try {
        await listener(meeting);
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'meeting-linked-listener',
          message: `a linked-minutes listener failed for meeting ${meeting.id}`,
          error,
        });
      }
    }
  }

  /**
   * The minutes, when `userId` may change them; otherwise the refusal a save
   * gives (404 for someone who can't read them, 403 for a reader who isn't
   * their author). The draft-from-notes flow asks this rather than restating
   * who edits minutes.
   */
  async editableBy(
    chapterId: string,
    id: string,
    userId: string,
  ): Promise<Meeting> {
    return (await this.editable(chapterId, id, userId)).meeting;
  }

  private async view(
    chapterId: string,
    meeting: Meeting,
    event: Event | null,
    viewerId: string,
    access: ViewerAccess,
  ): Promise<MeetingView> {
    const sections = await this.getTemplate(chapterId);
    // The check-ins go out only while the chapter shows Attendees: the
    // event's own roster is an officer read (`events:update`), and a chapter
    // that switched the section off chose not to show it to readers.
    const attendees =
      event && sections.includes('attendees')
        ? await this.attendeesOf(event.id)
        : null;
    return {
      meeting,
      // A draft reads with what the agenda marked Tabled (#6478), so it
      // shows an item marked since it was last saved. Posted minutes read
      // as posted: a mark made later doesn't change the record.
      content:
        meeting.status === 'posted'
          ? readMeetingContent(meeting.content)
          : withEventTabled(readMeetingContent(meeting.content), event),
      sections,
      attendees,
      event_end_time: event?.end_time ?? null,
      can_edit: meeting.created_by === viewerId || access.canEditAny,
      reads_whole_transcript:
        access.canEditAny ||
        (meeting.created_by === viewerId && access.canRecord),
      can_delete:
        access.canDelete ||
        (meeting.status === 'draft' && meeting.created_by === viewerId),
    };
  }

  /** The Attendees section: the event's check-ins, filled without typing. */
  private async attendeesOf(eventId: string): Promise<MeetingAttendees> {
    const rows = await this.attendanceRepo.findByEvent(eventId);
    const of = (status: string) =>
      rows.filter((row) => row.status === status).map((row) => row.user_id);
    return { present: of('PRESENT'), late: of('LATE'), excused: of('EXCUSED') };
  }

  // ── Writing helpers ───────────────────────────────────────────────────────

  private meetingTypeOf(value: string): MeetingType {
    if (value === STANDARDS_MEETING_TYPE) {
      // Before any text is stored or sent anywhere (§ Standards meetings).
      throw new InvalidInputError({
        code: 'meeting.standards_refused',
        message: STANDARDS_MEETING_REFUSAL,
      });
    }
    if (!isMeetingType(value)) {
      throw new InvalidInputError('Unknown meeting type.');
    }
    return value;
  }

  private async createEventFor(
    chapterId: string,
    userId: string,
    input: NonNullable<StartMeetingInput['new_event']>,
  ): Promise<Event> {
    // Starting minutes is enough (#4935): this event requires nobody, earns
    // no points and sends no push, so it can't do what `events:create`
    // guards. `meetings:edit` alone is not: linking orphaned minutes to a
    // new event still needs one of these two.
    const canCreate = await this.rbac.memberHasAnyPermission(
      chapterId,
      userId,
      [SystemPermissions.EVENTS_CREATE, SystemPermissions.MEETINGS_RECORD],
    );
    if (!canCreate) {
      throw new NotAllowedError(
        'Making an event for these minutes needs permission to start minutes. Pick the meeting’s event instead.',
      );
    }
    const roleIds = [...new Set(input.role_ids ?? [])];
    if (roleIds.length > 0) {
      const roles = await this.rbac.findByChapter(chapterId);
      const known = new Set(roles.map((role) => role.id));
      if (roleIds.some((id) => !known.has(id))) {
        throw new InvalidInputError(
          'One of those roles isn’t in this chapter.',
        );
      }
    }
    return this.events.create({
      chapter_id: chapterId,
      name: input.name.trim(),
      start_time: input.start_time,
      end_time: input.end_time,
      point_value: 0,
      is_mandatory: false,
      // Everyone, or only the picked roles, and nobody required.
      others_invited: roleIds.length === 0,
      optional_role_ids: roleIds.length > 0 ? roleIds : null,
      created_by: userId,
      silent: true,
    });
  }

  /**
   * Tells the members who can read the minutes that they are up (the event
   * invites them and they pass the folder's lists, #7889), leaving out
   * whoever posted them. The text of the minutes is never in the push.
   */
  private async notifyAudience(
    chapterId: string,
    meeting: Meeting,
    event: Event,
    posterId: string,
  ): Promise<void> {
    const audience = (await this.readersAmongMembers(chapterId, meeting, event))
      .filter((reader) => reader.user_id !== posterId)
      .map((reader) => reader.user_id);
    if (audience.length === 0) return;
    await this.notifications.notifyMembers(chapterId, audience, {
      title: 'Minutes posted',
      body: `The minutes from ${event.name} are up.`,
      category: 'events',
      priority: 'NORMAL',
      data: {
        target: { screen: 'events', eventId: event.id, meetingId: meeting.id },
      },
    });
  }

  /**
   * The chapter's members who can read these posted minutes, by the rule
   * every door uses (`readable`): `*` and `meetings:edit` holders the event
   * invites, and the rest of those it invites who pass the folder's lists.
   * One chapter-wide resolve of the roster, however many members.
   */
  private async readersAmongMembers(
    chapterId: string,
    meeting: Pick<Meeting, 'id'>,
    event: Event,
  ): Promise<ChapterMemberAccess[]> {
    const [members, lists] = await Promise.all([
      this.rbac.getChapterMemberAccess(chapterId, true),
      this.minutesLists(chapterId, [meeting.id]),
    ]);
    return members.filter(
      (member) =>
        isInvited(event, member.role_ids, member.user_id) &&
        (editsMeetings(member.permissions) ||
          lists.admits(meeting.id, member.channel_access)),
    );
  }

  /**
   * The members these minutes' meeting invites who can read them (#7889:
   * the folder's lists too), the poster included: what "everyone" on an
   * action item means when the minutes post (Paul, 2026-12-02, #6449). Who of them can be given a task
   * is the task rule's to say (`TaskAudienceService.includedAmong`). Empty for minutes
   * whose event is gone.
   */
  async invitedMemberIds(
    chapterId: string,
    meeting: Meeting,
  ): Promise<string[]> {
    const event = await this.liveEvent(chapterId, meeting);
    if (!event) return [];
    // Those it invites who can read the minutes (#7889): a task never points
    // a new member at minutes their folder keeps from them.
    return (await this.readersAmongMembers(chapterId, meeting, event)).map(
      (member) => member.user_id,
    );
  }

  /**
   * `invitedMemberIds` for minutes named by id: what "everyone" on a
   * suggested task from them means when an officer accepts it (#6631). The
   * caller has already been let at the suggestion, which is under the
   * minutes' own read rule. Empty for minutes that are gone.
   */
  async invitedMemberIdsOf(
    chapterId: string,
    meetingId: string,
  ): Promise<string[]> {
    const meeting = await this.meetingRepo.findById(chapterId, meetingId);
    return meeting ? this.invitedMemberIds(chapterId, meeting) : [];
  }

  /**
   * Tells the members who were at a meeting that a recording of it was
   * uploaded (`meetings.md` § Recording notice), leaving out the uploader.
   * "Who was there" is the event's check-ins; a meeting nobody checked in to
   * tells the members its event invites instead, so the notice is never
   * silently skipped. Minutes with no event have nobody to tell.
   */
  async notifyRecordingUploaded(
    chapterId: string,
    meeting: Meeting,
    uploaderId: string,
    notice: { title: string; body: string },
  ): Promise<number> {
    if (!meeting.event_id) return 0;
    const event = await this.liveEvent(chapterId, meeting);
    if (!event) return 0;
    const [attendees, members] = await Promise.all([
      this.attendeesOf(event.id),
      this.memberRepo.findByChapter(chapterId),
    ]);
    const there = new Set([...attendees.present, ...attendees.late]);
    const audience = members
      .filter((member) =>
        there.size > 0
          ? there.has(member.user_id)
          : isInvited(event, member.role_ids, member.user_id),
      )
      .map((member) => member.user_id)
      .filter((userId) => userId !== uploaderId);
    if (audience.length === 0) return 0;
    await this.notifications.notifyMembers(chapterId, audience, {
      ...notice,
      category: 'events',
      priority: 'NORMAL',
      // The event, not the minutes: they are a draft, which the members
      // being told cannot open.
      data: { target: { screen: 'events', eventId: event.id } },
    });
    return audience.length;
  }

  /** An action item's owner is someone in this chapter, or nobody. */
  private async assertOwnersAreMembers(
    chapterId: string,
    content: MeetingContentPatch,
  ): Promise<void> {
    const owners = new Set(
      (content.action_items ?? []).flatMap((item) =>
        actionItemNamedMembers(item),
      ),
    );
    // Whom an item's message is for is a member too (2026-12-03).
    const told = new Set(
      (content.action_items ?? []).flatMap((item) =>
        item.tell?.to_user_id ? [item.tell.to_user_id] : [],
      ),
    );
    if (owners.size === 0 && told.size === 0) return;
    const members = await this.memberRepo.findByChapter(chapterId);
    const inChapter = new Set(members.map((member) => member.user_id));
    if ([...owners].some((owner) => !inChapter.has(owner))) {
      throw new InvalidInputError(
        'An action item’s owner isn’t a member of this chapter.',
      );
    }
    if ([...told].some((member) => !inChapter.has(member))) {
      throw new InvalidInputError(
        'An action item’s message is for someone who isn’t a member of this chapter.',
      );
    }
  }

  /**
   * Every tabled item reads back as sent (#5522): one the shared schema
   * would drop on read is refused here instead. Where an item says it was
   * first tabled is kept only when those minutes are this chapter's and
   * still there: otherwise the item keeps its words and count and loses
   * the origin (#5534), so minutes deleted since never fail a save or a
   * draft, and no client can point one at another chapter's minutes.
   */
  private async tabledFromChapter(
    chapterId: string,
    tabled: readonly MeetingTabledItem[],
    stored: MeetingContent,
  ): Promise<MeetingTabledItem[]> {
    if (
      tabled.some((item) => !MeetingTabledItemSchema.safeParse(item).success)
    ) {
      throw new InvalidInputError(
        'A tabled item needs its text, and where it was first tabled as a meeting id and a start time with its offset, or neither.',
      );
    }
    const known = new Set(
      stored.tabled.flatMap((item) =>
        item.first_meeting_id ? [item.first_meeting_id] : [],
      ),
    );
    const named = [
      ...new Set(
        tabled.flatMap((item) =>
          item.first_meeting_id && !known.has(item.first_meeting_id)
            ? [item.first_meeting_id]
            : [],
        ),
      ),
    ];
    const missing = new Set<string>();
    for (const id of named) {
      if (!(await this.meetingRepo.findById(chapterId, id))) missing.add(id);
    }
    return tabled.map((item) =>
      item.first_meeting_id && missing.has(item.first_meeting_id)
        ? { ...item, first_meeting_id: null, first_start_time: null }
        : item,
    );
  }

  private alreadyStarted(): ConflictError {
    return new ConflictError({
      code: 'meeting.already_started',
      // No id: a draft is its author's, so another officer learns only that
      // minutes exist (§ Who can read minutes).
      message: 'This meeting already has minutes.',
    });
  }

  private stale(): ConflictError {
    return new ConflictError({
      code: 'meeting.stale',
      message:
        'Someone else saved these minutes while you were editing. Reload to see their changes.',
    });
  }
}

/** Whether a link to a meeting can no longer be undone. */
export function linkSettled(
  meeting: Pick<Meeting, 'event_linked_at'>,
  now: number = Date.now(),
): boolean {
  return (
    !meeting.event_linked_at ||
    now - Date.parse(meeting.event_linked_at) >= MINUTES_LINK_UNDO_MS
  );
}

function otherLabelFor(
  type: MeetingType,
  label: string | null | undefined,
): string | null {
  if (type !== 'other') return null;
  const trimmed = label?.trim();
  return trimmed ? trimmed : null;
}

/**
 * The items as they are stored (`normalizedActionItemWho`), or the refusal
 * for one sent for several named members and for everyone invited at once.
 */
function checkedActionItemWho(items: MeetingActionItem[]): MeetingActionItem[] {
  return items.map((item) => {
    const normalized = normalizedActionItemWho(item);
    if (!normalized) {
      throw new InvalidInputError({
        code: 'meeting.action_item.who',
        message:
          'An action item is for several named members or for everyone invited, not both.',
      });
    }
    return normalized;
  });
}

/**
 * An action item keeps its details through a save that doesn't send them
 * (a build from before them, or one that doesn't edit them): an item sent
 * without the field takes the stored item's with the same words, matched as
 * the item's task is (`minutesActionItemMatchKey`). When an older build
 * reworded an item, so no words match, a list of the same length takes the
 * details from the same place, unless that stored item's words are still in
 * the list. One sent with null or empty details clears them.
 */
export function keepActionItemDetails(
  next: readonly MeetingActionItem[],
  stored: readonly MeetingActionItem[],
): MeetingActionItem[] {
  const detailsOf = new Map(
    stored.flatMap((item) =>
      item.details
        ? [[minutesActionItemMatchKey(item.text), item.details] as const]
        : [],
    ),
  );
  const nextKeys = new Set(
    next.map((item) => minutesActionItemMatchKey(item.text)),
  );
  return next.map((item, at) => {
    if (item.details !== undefined) {
      return item.details ? item : withoutDetails(item);
    }
    const byWords = detailsOf.get(minutesActionItemMatchKey(item.text));
    if (byWords) return { ...item, details: byWords };
    const there = next.length === stored.length ? stored[at] : undefined;
    const byPlace =
      there?.details && !nextKeys.has(minutesActionItemMatchKey(there.text))
        ? there.details
        : undefined;
    return byPlace ? { ...item, details: byPlace } : item;
  });
}

/**
 * A save from a build that doesn't know an item's message (every build from
 * before 2026-12-03) keeps it: an item sent without `tell` takes the stored
 * item's with the same words. Sending `tell`, null included, is that
 * client's own answer. By the words only, as `keepActionItemWho`.
 */
export function keepActionItemTell(
  next: readonly MeetingActionItem[],
  stored: readonly MeetingActionItem[],
): MeetingActionItem[] {
  const tellOf = new Map(
    stored.flatMap((item) =>
      item.tell
        ? [[minutesActionItemMatchKey(item.text), item.tell] as const]
        : [],
    ),
  );
  if (tellOf.size === 0) return [...next];
  return next.map((item) => {
    if (item.tell !== undefined) return item;
    const kept = tellOf.get(minutesActionItemMatchKey(item.text));
    return kept ? { ...item, tell: kept } : item;
  });
}

function withoutDetails(item: MeetingActionItem): MeetingActionItem {
  const rest = { ...item };
  delete rest.details;
  return rest;
}

/**
 * A tabled matter keeps where it was first tabled (#5522): a list written
 * without it (a draft asked for again) takes the first date and count of
 * the stored item with the same words, so drafting again never makes a
 * carried matter read as new.
 */
function keepTabledOrigins(
  next: readonly MeetingTabledItem[],
  stored: readonly MeetingTabledItem[],
): MeetingTabledItem[] {
  const key = agendaMatterKey;
  const carried = new Map(
    stored
      .filter((item) => item.first_meeting_id)
      .map((item) => [key(item.text), item]),
  );
  return next.map((item) => {
    if (item.first_meeting_id) return item;
    const origin = carried.get(key(item.text));
    return origin
      ? {
          ...item,
          first_meeting_id: origin.first_meeting_id,
          first_start_time: origin.first_start_time,
          times: Math.max(item.times, origin.times),
        }
      : item;
  });
}

/**
 * The minutes with each item their meeting's agenda marked Tabled on the
 * Tabled list (#6478, `withAgendaTabled`). Minutes with no event keep
 * theirs as they are.
 */
function withEventTabled(
  content: MeetingContent,
  event: Pick<Event, 'agenda'> | null,
): MeetingContent {
  if (!event) return content;
  return {
    ...content,
    tabled: withAgendaTabled(content.tabled, readEventAgenda(event.agenda)),
  };
}

/** Only the known sections of a patch, so a stray key is never stored. */
function pickContent(patch: MeetingContentPatch): MeetingContentPatch {
  const out: MeetingContentPatch = {};
  if (patch.tldr !== undefined) out.tldr = patch.tldr;
  if (patch.summary !== undefined) out.summary = patch.summary;
  if (patch.announcements !== undefined)
    out.announcements = patch.announcements;
  if (patch.decisions !== undefined) out.decisions = patch.decisions;
  if (patch.action_items !== undefined) out.action_items = patch.action_items;
  if (patch.tabled !== undefined) out.tabled = patch.tabled;
  // Soonest first, as Coming up reads them (#5562).
  if (patch.dates !== undefined) {
    out.dates = [...patch.dates].sort((a, b) => a.date.localeCompare(b.date));
  }
  if (patch.officer_reports !== undefined) {
    out.officer_reports = patch.officer_reports;
  }
  if (patch.old_business !== undefined) out.old_business = patch.old_business;
  if (patch.new_business !== undefined) out.new_business = patch.new_business;
  if (patch.discussion_log !== undefined) {
    out.discussion_log = patch.discussion_log;
  }
  return out;
}

function toMeetingSummary(row: Meeting): MeetingSummary {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out
  const { transcript, whole_transcript, ...rest } = row;
  return { ...rest, has_transcript: transcript !== null };
}

/**
 * What a Documents row shows of posted minutes (#5949), from the row as read.
 */
function postedMinutesFacts(
  row: Pick<
    MeetingSummary,
    | 'id'
    | 'event_name'
    | 'event_start_time'
    | 'meeting_type'
    | 'other_label'
    | 'content'
    | 'has_transcript'
  >,
): PostedMinutesFacts {
  const content = readMeetingContent(row.content);
  return {
    meeting_id: row.id,
    event_name: row.event_name,
    event_start_time: row.event_start_time,
    meeting_type: row.meeting_type,
    other_label: row.other_label,
    decision_count: content.decisions.length,
    action_item_count: content.action_items.length,
    recorded: row.has_transcript,
    gist: minutesGist(content.tldr),
    in_short: minutesInShort(content.tldr),
    decided: minutesDecided(content.decisions),
  };
}

/** One group the Readers picker shows (#7889), with how it stands. */
interface MinutesReaderGroup {
  /** `role:<id>` or `tier:<id>`, as lists name it. */
  entry: string;
  /** The role's or tier's name; `null` for one this chapter no longer has. */
  label: string | null;
  /** How many members holding it the event invites. */
  count: number;
  /**
   * `on_folder`: the folder's list names it. `always`: the list names it and
   * the caller's rank keeps it there. `added`: these minutes add it.
   * `invited_off`: the event invites some of them but the folder leaves them
   * out. `not_invited`: the event invites none of them.
   */
  state: 'on_folder' | 'always' | 'added' | 'invited_off' | 'not_invited';
}

/** Who can read a set of minutes, as `MeetingService.readers` counts them. */
export interface MinutesReaders {
  /** Where they are (or will be) filed; `null` before the Minutes folder exists. */
  folder: { id: string; name: string } | null;
  /** The folder is open to the whole chapter (a deliberate choice). */
  folder_open_to_everyone: boolean;
  readers_added: string[] | null;
  groups: MinutesReaderGroup[];
  /** How many members can read them: the read rule over the roster. */
  total: number;
  /** The lists let someone read whom the event doesn't invite. */
  leaves_out: boolean;
}

/** Whether `permissions` read every minutes (`*` or `meetings:edit`). */
function editsMeetings(permissions: ReadonlySet<string>): boolean {
  return (
    permissions.has(SystemPermissions.WILDCARD) ||
    permissions.has(SystemPermissions.MEETINGS_EDIT)
  );
}

/**
 * The folder a draft's minutes will be filed in (`file_minutes_document`):
 * its repeating meeting's own folder when the chapter has one, else the
 * chapter's Minutes folder (which a new series folder copies its list from).
 */
function minutesFolderFor(
  folders: readonly ChapterDocumentFolder[],
  event: Event | null,
): ChapterDocumentFolder | null {
  const seriesKey = event ? eventSeriesKey(event) : null;
  return (
    (seriesKey !== null
      ? folders.find((folder) => folder.minutes_series_key === seriesKey)
      : undefined) ?? minutesRootOf(folders)
  );
}

/**
 * The chapter's Minutes folder as `file_minutes_document` finds it: the one
 * keyed `root`, else a "Minutes" or "Meeting Minutes" folder the chapter
 * keeps that no series or Drive owns (taken as the root on the first
 * filing), "Minutes" first, then by order and name.
 */
function minutesRootOf(
  folders: readonly ChapterDocumentFolder[],
): ChapterDocumentFolder | null {
  const keyed = folders.find(
    (folder) => folder.minutes_series_key === MINUTES_ROOT_FOLDER_KEY,
  );
  if (keyed) return keyed;
  const named = (folder: ChapterDocumentFolder) =>
    folder.name.trim().toLowerCase();
  return (
    folders
      .filter(
        (folder) =>
          folder.minutes_series_key === null &&
          folder.drive_folder_id === null &&
          isMinutesFolderName(folder.name),
      )
      .sort(
        (a, b) =>
          Number(named(b) === 'minutes') - Number(named(a) === 'minutes') ||
          a.sort_order - b.sort_order ||
          a.name.localeCompare(b.name),
      )[0] ?? null
  );
}

/**
 * `closed_document_list` in TypeScript: the chapter's Actives role and its
 * top tier, the list the Minutes folder is made with.
 */
function closedList(
  roles: readonly { id: string; system_key?: string | null }[],
  tiers: readonly { id: string; position: number }[],
): string[] | null {
  const actives = roles.find(
    (role) => role.system_key === ACTIVE_ROLE_SYSTEM_KEY,
  );
  // The President's list: `*` keeps no tier, so the top tier stands in.
  return defaultFolderList(
    actives?.id ?? null,
    { rank: 0, wildcard: true },
    tiers,
  );
}

/** `MinutesLists` over rows and folders already read. */
function minutesListsFrom(
  rows: readonly MinutesRowLists[],
  folders: readonly ChapterDocumentFolder[],
): MinutesLists {
  const byMeeting = new Map(
    rows.flatMap((row) => (row.meeting_id ? [[row.meeting_id, row]] : [])),
  );
  const lists = folderListsByName(folders);
  const root = minutesRootOf(folders);
  const inPlay = listsInPlay([
    ...rows.flatMap((row) => [
      row.who_can_see,
      row.also_seen_by,
      row.folder !== null ? lists.get(row.folder) : null,
    ]),
    root?.who_can_see,
  ]);
  return {
    inPlay,
    admits: (meetingId, holder) =>
      minutesListsAdmit(
        byMeeting.get(meetingId),
        lists,
        root?.name ?? null,
        holder,
      ),
  };
}
