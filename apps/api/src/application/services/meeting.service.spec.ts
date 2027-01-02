import {
  LEFT_OUT_OF_EVENTS,
  newEventAudience,
  olderEventAudience,
} from '#test/helpers/event-audience.fixture';
import { BASE_ROLE } from '#test/helpers/inclusions.fixture';
import { EMPTY_MEETING_CONTENT, MEETING_LIST_LIMIT } from '@repo/validation';
import { SupabaseQueryError } from '../../infrastructure/supabase/supabase-query-error';
import type {
  ActivityMinutesReadOptions,
  IMeetingRepository,
} from '#domain/repositories/meeting.repository.interface';
import type { IAttendanceRepository } from '#domain/repositories/attendance.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import {
  LIVE_RECORDING_STALE_MS,
  MINUTES_DELETE_UNDO_MS,
  MINUTES_LINK_UNDO_MS,
  type Meeting,
  type MeetingSummary,
} from '#domain/entities/meeting.entity';
import type { Event } from '#domain/entities/event.entity';
import type { Member } from '#domain/entities/member.entity';
import {
  keepActionItemDetails,
  keepActionItemTell,
  MeetingService,
} from './meeting.service';
import type { EventService } from './event.service';
import type { RbacService } from './rbac.service';
import type { NotificationService } from './notification.service';
import { isInvited } from './event-role-targeting';
import type { ChannelAccessHolder } from '#domain/utils/channel-access';
import type {
  ChapterDocumentFolder,
  MinutesRowLists,
} from '#domain/entities/chapter-document.entity';
import type { IChapterDocumentRepository } from '#domain/repositories/chapter-document.repository.interface';
import type { IChapterDocumentFolderRepository } from '#domain/repositories/chapter-document-folder.repository.interface';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

const CHAPTER = 'ch-1';
const EXEC_ROLE = 'role-exec';
const MEMBER_ROLE = 'role-member';
const NEW_ROLE = 'role-new';

// The secretary holds the exec role and writes minutes; the president holds
// everything; Jake is an ordinary member.
const SECRETARY = 'user-secretary';
const PRESIDENT = 'user-president';
const JAKE = '00000000-0000-4000-8000-00000000000a';
const VP = 'user-vp';

const PERMISSIONS: Record<string, string[]> = {
  [SECRETARY]: ['members:view', 'meetings:record', 'events:create'],
  [VP]: ['members:view', 'meetings:record'],
  [PRESIDENT]: ['*'],
  [JAKE]: ['members:view'],
};

const member = (userId: string, roleIds: string[]): Member =>
  ({
    id: `m-${userId}`,
    user_id: userId,
    chapter_id: CHAPTER,
    role_ids: roleIds,
  }) as unknown as Member;

const MEMBERS: Member[] = [
  member(SECRETARY, [EXEC_ROLE]),
  member(VP, [EXEC_ROLE]),
  member(PRESIDENT, [EXEC_ROLE]),
  member(JAKE, [MEMBER_ROLE]),
];

const event = (overrides: Partial<Event> = {}): Event => ({
  id: 'evt-chapter',
  chapter_id: CHAPTER,
  name: 'Chapter meeting',
  description: null,
  location: null,
  start_time: '2026-11-10T00:00:00.000Z',
  end_time: '2026-11-10T01:00:00.000Z',
  timing: 'timed',
  start_date: null,
  end_date: null,
  is_tentative: false,
  calendar_only: false,
  point_value: 10,
  is_mandatory: true,
  recurrence_rule: null,
  parent_event_id: null,
  required_role_ids: null,
  optional_role_ids: null,
  excluded_role_ids: null,
  others_invited: true,
  attendance_picks: null,
  notes: null,
  check_in_zone: null,
  check_in_zone_name: null,
  check_in_opens_minutes: 10,
  event_type_id: null,
  agenda: [],
  agenda_revision: 0,
  attachments: [],
  created_by: SECRETARY,
  created_at: '2026-11-01T00:00:00.000Z',
  ...overrides,
});

const CHAPTER_EVENT = event();
// Invites only the exec roles, the way an Exec meeting is set up.
const EXEC_EVENT = event({
  id: 'evt-exec',
  name: 'Exec meeting',
  others_invited: false,
  required_role_ids: [EXEC_ROLE],
});

const meeting = (overrides: Partial<Meeting> = {}): Meeting => ({
  id: 'mtg-1',
  chapter_id: CHAPTER,
  event_id: CHAPTER_EVENT.id,
  event_name: CHAPTER_EVENT.name,
  event_start_time: CHAPTER_EVENT.start_time,
  meeting_type: 'chapter',
  other_label: null,
  status: 'draft',
  content: { ...EMPTY_MEETING_CONTENT },
  created_by: SECRETARY,
  updated_by: SECRETARY,
  posted_by: null,
  posted_at: null,
  created_at: '2026-11-10T02:00:00.000Z',
  updated_at: '2026-11-10T02:00:00.000Z',
  readers_added: null,
  transcript: null,
  ...overrides,
});

/** A row as the lists read it: without its transcripts, and whether it was recorded. */
const asSummary = (row: Meeting): MeetingSummary => {
  const { transcript, whole_transcript, ...rest } = row;
  return { ...rest, has_transcript: transcript !== null };
};

const newestFirst = (list: Meeting[]) =>
  [...list].sort(
    (a, b) => Date.parse(b.event_start_time) - Date.parse(a.event_start_time),
  );

/** What a member holds for lists: `role:` per role, and `*` from PERMISSIONS. */
const holderOf = (
  member: Pick<Member, 'user_id' | 'role_ids'> | null | undefined,
): ChannelAccessHolder => ({
  entries: new Set((member?.role_ids ?? []).map((id) => `role:${id}`)),
  wildcard: member ? (PERMISSIONS[member.user_id] ?? []).includes('*') : false,
  holdsMembersView: true,
});

/** A member as a whole-audience check is handed them, already resolved. */
const AUDIENCE = new Map(
  MEMBERS.map((row) => [
    row.user_id,
    {
      user_id: row.user_id,
      permissions: new Set(PERMISSIONS[row.user_id] ?? []),
      role_ids: row.role_ids,
      channel_access: holderOf(row),
    },
  ]),
);
const audience = (userId: string) => AUDIENCE.get(userId)!;

describe('MeetingService', () => {
  let events: Map<string, Event>;
  let rows: Map<string, Meeting>;
  // Deleted minutes held for Undo; no `minutes` once Undo has passed.
  let deleted: Map<
    string,
    {
      chapterId: string;
      deletedBy: string;
      at: number;
      minutes: Meeting | null;
    }
  >;
  let repo: jest.Mocked<IMeetingRepository>;
  let attendance: jest.Mocked<Pick<IAttendanceRepository, 'findByEvent'>>;
  let eventService: jest.Mocked<
    Pick<
      EventService,
      'findById' | 'findVisibleByIds' | 'visibleToAll' | 'create' | 'delete'
    >
  >;
  let notifyMembers: jest.Mock;
  let service: MeetingService;
  // The Documents rows that file minutes (#7889), by meeting id, and the
  // chapter's folders: an open Minutes folder unless a test closes it.
  let minutesRows: Map<string, MinutesRowLists>;
  let folders: ChapterDocumentFolder[];
  // Members a test adds past MEMBERS (a new member, #7889).
  let extraMembers: Member[];
  let documents: jest.Mocked<
    Pick<IChapterDocumentRepository, 'findMinutesLists'>
  >;
  // Drafts with a recording row (`meeting_recordings`) that hasn't failed.
  let recordedDrafts: Set<string>;
  // Drafts someone has written notes on, and who is recording which now.
  let notedDrafts: Set<string>;
  let liveRecorders: Map<string, { userId: string; seenAt: string }>;

  const has = (userId: string, permission: string) => {
    const held = PERMISSIONS[userId] ?? [];
    return held.includes('*') || held.includes(permission);
  };
  // The event read rule as `EventService` applies it (`isEventVisibleTo`).
  const sees = (userId: string, row: Event) =>
    has(userId, 'events:update') ||
    isInvited(
      row,
      [...MEMBERS, ...extraMembers].find((m) => m.user_id === userId)
        ?.role_ids ?? [],
      userId,
    );

  beforeEach(() => {
    events = new Map([
      [CHAPTER_EVENT.id, CHAPTER_EVENT],
      [EXEC_EVENT.id, EXEC_EVENT],
    ]);
    rows = new Map();
    deleted = new Map();
    recordedDrafts = new Set();
    notedDrafts = new Set();
    liveRecorders = new Map();
    repo = {
      findById: jest.fn(async (_chapterId, id) => rows.get(id) ?? null),
      findByIds: jest.fn(async (_chapterId: string, ids: readonly string[]) =>
        ids.flatMap((id) => rows.get(id) ?? []),
      ),
      // As the repository answers it: posted rows only, no transcript.
      findPostedSummaries: jest.fn(
        async (_chapterId: string, ids: readonly string[]) =>
          ids.flatMap((id) => {
            const row = rows.get(id);
            if (!row || row.status !== 'posted') return [];
            return [asSummary(row)];
          }),
      ),
      findByEvent: jest.fn(
        async (_chapterId, eventId) =>
          [...rows.values()].find((row) => row.event_id === eventId) ?? null,
      ),
      // Newest meeting first, at most `limit`, without transcript, as the Supabase query reads.
      findByChapter: jest.fn(async (_chapterId: string, limit: number) =>
        newestFirst([...rows.values()])
          .slice(0, limit)
          .map(asSummary),
      ),
      findReadersTranscriptsDue: jest.fn(),
      markReadersTranscriptsTried: jest.fn(),
      saveReadersTranscript: jest.fn(),
      findLinkedBetween: jest.fn(async (after: string, before: string) =>
        [...rows.values()].filter(
          (row) =>
            row.status === 'draft' &&
            row.event_id &&
            row.event_linked_at &&
            row.event_linked_at > after &&
            row.event_linked_at <= before,
        ),
      ),
      findDrafts: jest.fn(async (_chapterId: string, limit: number) =>
        newestFirst(
          [...rows.values()].filter(
            (row) => row.status === 'draft' && row.event_id,
          ),
        ).slice(0, limit),
      ),
      readActivityMinutes: jest.fn(
        async (
          _chapterId: string,
          userId: string,
          options: ActivityMinutesReadOptions,
        ) => ({
          with_minutes: [
            ...new Set(
              [...rows.values()].flatMap((row) =>
                row.event_id && options.endedEventIds.includes(row.event_id)
                  ? [row.event_id]
                  : [],
              ),
            ),
          ],
          no_minutes: [],
          drafts: [...rows.values()].filter(
            (row) => row.status === 'draft' && row.created_by === userId,
          ),
          recorded: [],
          with_notes: [],
          live_recorders: [...liveRecorders]
            .filter(([, live]) => live.seenAt >= options.liveSince)
            .map(([meetingId, live]) => ({
              meeting_id: meetingId,
              user_id: live.userId,
            })),
          notes: [],
        }),
      ),
      findPostedSince: jest.fn(
        async (_chapterId: string, _since: string, _limit: number) =>
          [...rows.values()].filter((row) => row.status === 'posted'),
      ),
      findPostedBefore: jest.fn(
        async (
          _chapterId: string,
          before: string,
          meetingType: Meeting['meeting_type'] | null,
          limit: number,
        ) =>
          newestFirst(
            [...rows.values()].filter(
              (row) =>
                row.status === 'posted' &&
                row.event_start_time < before &&
                (meetingType === null || row.meeting_type === meetingType),
            ),
          ).slice(0, limit),
      ),
      create: jest.fn(async (data) => {
        const row = meeting({ ...data, id: `mtg-${rows.size + 1}` });
        rows.set(row.id, row);
        return row;
      }),
      update: jest.fn(async (_chapterId, id, expected, data) => {
        const row = rows.get(id);
        if (!row || row.updated_at !== expected) return null;
        const next = {
          ...row,
          ...data,
          updated_at: new Date(Date.parse(row.updated_at) + 1000).toISOString(),
        };
        rows.set(id, next);
        return next;
      }),
      delete: jest.fn(async (chapterId, id, deletedBy) => {
        const minutes = rows.get(id);
        if (!minutes) return false;
        rows.delete(id);
        deleted.set(id, { chapterId, deletedBy, at: Date.now(), minutes });
        return true;
      }),
      restoreDeleted: jest.fn(async (_chapterId, id, restoredBy, since) => {
        const held = deleted.get(id);
        if (
          !held?.minutes ||
          held.deletedBy !== restoredBy ||
          held.at <= Date.parse(since)
        ) {
          return 'gone';
        }
        const taken = [...rows.values()].some(
          (row) => row.event_id && row.event_id === held.minutes?.event_id,
        );
        if (taken) return 'event_taken';
        rows.set(id, held.minutes);
        deleted.delete(id);
        return 'restored';
      }),
      settleDeletedBefore: jest.fn(async (before) =>
        [...deleted].flatMap(([id, held]) => {
          if (held.at > Date.parse(before)) return [];
          held.minutes = null;
          return [{ chapter_id: held.chapterId, meeting_id: id }];
        }),
      ),
      dropDeleted: jest.fn(async (_chapterId, id) => {
        deleted.delete(id);
      }),
      findRecordedIds: jest.fn(
        async (_chapterId: string, ids: readonly string[]) =>
          new Set(ids.filter((id) => recordedDrafts.has(id))),
      ),
      findWithNotesIds: jest.fn(
        async (_chapterId: string, ids: readonly string[]) =>
          new Set(ids.filter((id) => notedDrafts.has(id))),
      ),
      // Both honour the cutoff, as the Supabase repository's `seen_at >=`
      // filter does, so a beat older than it reads as stopped.
      findLiveRecorders: jest.fn(
        async (_chapterId: string, ids: readonly string[], since: string) =>
          new Map(
            [...liveRecorders]
              .filter(([id, row]) => ids.includes(id) && row.seenAt >= since)
              .map(([id, row]) => [id, row.userId]),
          ),
      ),
      findLiveRecordings: jest.fn(async (_chapterId: string, since: string) =>
        [...liveRecorders]
          .filter(([, row]) => row.seenAt >= since)
          .map(([meetingId, row]) => ({
            meeting_id: meetingId,
            chapter_id: CHAPTER,
            user_id: row.userId,
            started_at: row.seenAt,
            seen_at: row.seenAt,
          })),
      ),
      markLiveRecording: jest.fn(
        async (_chapterId: string, id: string, userId: string, now: string) => {
          liveRecorders.set(id, { userId, seenAt: now });
        },
      ),
      clearLiveRecording: jest.fn(
        async (_chapterId: string, id: string, userId: string) => {
          if (liveRecorders.get(id)?.userId === userId) {
            liveRecorders.delete(id);
          }
        },
      ),
      findTemplate: jest.fn().mockResolvedValue(null),
      upsertTemplate: jest.fn(async (chapterId, sections, updatedBy) => ({
        chapter_id: chapterId,
        sections,
        updated_by: updatedBy,
        updated_at: '2026-11-10T00:00:00.000Z',
      })),
    };
    attendance = {
      findByEvent: jest.fn().mockResolvedValue([
        { user_id: JAKE, status: 'PRESENT' },
        { user_id: VP, status: 'LATE' },
        { user_id: PRESIDENT, status: 'EXCUSED' },
        { user_id: 'user-absent', status: 'ABSENT' },
      ]),
    };
    eventService = {
      findById: jest.fn(
        async (id: string, _chapterId: string, viewer?: string) => {
          const row = events.get(id);
          if (!row || (viewer && !sees(viewer, row))) {
            throw new NotFoundError('Event not found');
          }
          return row;
        },
      ),
      findVisibleByIds: jest.fn(
        async (ids: string[], _chapterId: string, viewer: string) =>
          ids
            .map((id) => events.get(id))
            .filter((row): row is Event => !!row && sees(viewer, row)),
      ),
      visibleToAll: jest.fn(
        async (
          ids: readonly string[],
          _chapterId: string,
          viewers: Parameters<EventService['visibleToAll']>[2],
        ) =>
          new Set(
            ids.filter((id) => {
              const row = events.get(id);
              return (
                !!row &&
                viewers.every((viewer) =>
                  sees(
                    Object.keys(PERMISSIONS).find(
                      (userId) =>
                        audience(userId).permissions === viewer.permissions,
                    )!,
                    row,
                  ),
                )
              );
            }),
          ),
      ),
      create: jest.fn(async ({ attachments: _attachments, ...input }) => {
        const row = event({
          ...input,
          id: 'evt-new',
          notes: null,
        });
        events.set(row.id, row);
        return row;
      }),
      delete: jest.fn(async (id: string, _chapterId: string) => {
        events.delete(id);
      }),
    };
    notifyMembers = jest.fn().mockResolvedValue(undefined);
    minutesRows = new Map();
    extraMembers = [];
    folders = [
      {
        id: 'folder-minutes',
        chapter_id: CHAPTER,
        name: 'Minutes',
        sort_order: 0,
        created_at: '2026-01-01T00:00:00.000Z',
        pinned_at: null,
        who_can_see: null,
        can_edit: [],
        can_manage: [],
        drive_folder_id: null,
        drive_parent_id: null,
        minutes_series_key: 'root',
      },
    ];
    documents = {
      findMinutesLists: jest.fn(
        async (_chapterId: string, ids: readonly string[]) =>
          ids.flatMap((id) => {
            const row = minutesRows.get(id);
            return row ? [row] : [];
          }),
      ),
    };
    const allMembers = () => [...MEMBERS, ...extraMembers];
    const rbac = {
      getChannelAccessHolder: jest.fn(
        async (_chapterId: string, member: Member | null) => holderOf(member),
      ),
      getChapterMemberAccess: jest.fn(async () =>
        allMembers().map((row) => ({
          user_id: row.user_id,
          permissions: new Set(PERMISSIONS[row.user_id] ?? []),
          role_ids: row.role_ids,
          channel_access: holderOf(row),
        })),
      ),
      getRankContext: jest.fn(async () => ({
        reach: { rank: 0, wildcard: true },
        roles: [
          { id: EXEC_ROLE, name: 'Exec board', system_key: null },
          { id: MEMBER_ROLE, name: 'Actives', system_key: 'MEMBER' },
          { id: NEW_ROLE, name: 'New members', system_key: 'NEW_MEMBER' },
        ],
        tiers: [],
        positions: new Map(),
      })),
      getEffectivePermissions: jest.fn(
        async (_chapterId: string, userId: string) => PERMISSIONS[userId] ?? [],
      ),
      memberHasAnyPermission: jest.fn(
        async (_chapterId: string, userId: string, wanted: string[]) =>
          wanted.some((permission) => has(userId, permission)),
      ),
      findByChapter: jest
        .fn()
        .mockResolvedValue([{ id: EXEC_ROLE }, { id: MEMBER_ROLE }]),
    };
    const memberRepo = {
      findByChapter: jest.fn(async () => allMembers()),
      findByUserAndChapter: jest.fn(
        async (userId: string) =>
          allMembers().find((row) => row.user_id === userId) ?? null,
      ),
    };
    service = new MeetingService(
      repo,
      attendance as unknown as IAttendanceRepository,
      memberRepo as unknown as IMemberRepository,
      eventService as unknown as EventService,
      rbac as unknown as RbacService,
      { notifyMembers } as unknown as NotificationService,
      documents as unknown as IChapterDocumentRepository,
      {
        findByChapter: jest.fn(async () => folders),
      } as unknown as IChapterDocumentFolderRepository,
    );
  });

  describe('listFacts (#5290)', () => {
    it('keys a repeating event by its first event, with the rule, and counts what the minutes hold', async () => {
      // A generated occurrence points at its series' head.
      events.set(
        'evt-head',
        event({ id: 'evt-head', recurrence_rule: 'WEEKLY' }),
      );
      events.set(
        'evt-occ',
        event({
          id: 'evt-occ',
          parent_event_id: 'evt-head',
          recurrence_rule: null,
        }),
      );
      const occurrence = meeting({
        id: 'mtg-occ',
        event_id: 'evt-occ',
        status: 'posted',
        transcript: 'Words.',
        content: {
          ...EMPTY_MEETING_CONTENT,
          tldr: '- Dues are due Friday.\n- Formal is set.',
          decisions: [{ text: 'Dues due Friday', vote: null }],
          action_items: [
            { text: 'Book the venue', owner_user_id: null, due_date: null },
            { text: 'Send reminder', owner_user_id: null, due_date: null },
          ],
        },
      });
      const oneOff = meeting({ id: 'mtg-one' });
      recordedDrafts.add('mtg-one');
      const facts = await service.listFacts(CHAPTER, PRESIDENT, [
        asSummary(occurrence),
        asSummary(oneOff),
      ]);
      expect(facts.get('mtg-occ')).toEqual({
        series_key: 'evt-head',
        series_rule: 'WEEKLY',
        decision_count: 1,
        action_item_count: 2,
        recorded: true,
        gist: 'Dues are due Friday.',
        in_short: ['Dues are due Friday.', 'Formal is set.'],
        decided: ['Dues due Friday'],
        event_type_id: null,
        event_timing: 'timed',
        event_start_date: null,
        event_end_date: null,
        started: true,
        recording_by: null,
      });
      expect(facts.get('mtg-one')).toEqual({
        series_key: null,
        series_rule: null,
        decision_count: 0,
        action_item_count: 0,
        recorded: true,
        gist: null,
        in_short: [],
        decided: [],
        event_type_id: null,
        event_timing: 'timed',
        event_start_date: null,
        event_end_date: null,
        started: true,
        recording_by: null,
      });
    });

    it("keys minutes on a series' first event by its own id", async () => {
      events.set(
        'evt-first',
        event({ id: 'evt-first', recurrence_rule: 'WEEKLY' }),
      );
      const first = meeting({
        id: 'mtg-first',
        event_id: 'evt-first',
        status: 'posted',
      });
      const facts = await service.listFacts(CHAPTER, PRESIDENT, [
        asSummary(first),
      ]);
      expect(facts.get('mtg-first')).toMatchObject({
        series_key: 'evt-first',
        series_rule: 'WEEKLY',
      });
    });

    it('reads each event once for the list, reusing what the read rule loaded', async () => {
      events.set('evt-x', event({ id: 'evt-x' }));
      rows.set(
        'mtg-x',
        meeting({ id: 'mtg-x', event_id: 'evt-x', status: 'posted' }),
      );
      eventService.findVisibleByIds.mockClear();
      const { rows: listed, facts } = await service.listWithFacts(
        CHAPTER,
        JAKE,
      );
      expect(listed.map((row) => row.id)).toEqual(['mtg-x']);
      expect(facts.get('mtg-x')).toBeDefined();
      const asked = eventService.findVisibleByIds.mock.calls.flatMap(
        ([ids]) => [...ids],
      );
      expect(asked.filter((id) => id === 'evt-x')).toHaveLength(1);
    });

    it('reads events a hundred ids at a time', async () => {
      const many = Array.from({ length: 150 }, (_, i) =>
        meeting({ id: `mtg-${i}`, event_id: `evt-${i}`, status: 'posted' }),
      );
      eventService.findVisibleByIds.mockClear();
      await service.listFacts(CHAPTER, PRESIDENT, many.map(asSummary));
      const sizes = eventService.findVisibleByIds.mock.calls.map(
        ([ids]) => ids.length,
      );
      expect(Math.max(...sizes)).toBeLessThanOrEqual(100);
      expect(sizes.filter((size) => size > 0)).toEqual([100, 50]);
    });

    it('gives no series for an event the reader cannot see, and asks about recordings only for drafts', async () => {
      const posted = meeting({
        id: 'mtg-exec',
        event_id: EXEC_EVENT.id,
        status: 'posted',
      });
      events.set(EXEC_EVENT.id, { ...EXEC_EVENT, recurrence_rule: 'WEEKLY' });
      const facts = await service.listFacts(CHAPTER, JAKE, [asSummary(posted)]);
      expect(facts.get('mtg-exec')).toMatchObject({
        series_key: null,
        recorded: false,
      });
      expect(repo.findRecordedIds).toHaveBeenCalledWith(CHAPTER, []);
    });

    it('lists posted rows with a transcript as recorded with and without eventId, and rows without one as not recorded', async () => {
      events.set('evt-heard', event({ id: 'evt-heard' }));
      events.set('evt-quiet', event({ id: 'evt-quiet' }));
      rows.set(
        'mtg-heard',
        meeting({
          id: 'mtg-heard',
          event_id: 'evt-heard',
          status: 'posted',
          transcript: 'Speaker 1: hello',
        }),
      );
      rows.set(
        'mtg-quiet',
        meeting({
          id: 'mtg-quiet',
          event_id: 'evt-quiet',
          status: 'posted',
          transcript: null,
        }),
      );

      const all = await service.listWithFacts(CHAPTER, JAKE);
      expect(all.facts.get('mtg-heard')?.recorded).toBe(true);
      expect(all.facts.get('mtg-quiet')?.recorded).toBe(false);
      for (const item of all.rows) {
        expect('transcript' in item).toBe(false);
      }

      const byEvent = await service.listWithFacts(CHAPTER, JAKE, 'evt-heard');
      expect(byEvent.rows.map((r) => [r.id, r.has_transcript])).toEqual([
        ['mtg-heard', true],
      ]);
      expect('transcript' in byEvent.rows[0]).toBe(false);
      expect(byEvent.facts.get('mtg-heard')?.recorded).toBe(true);

      const quietByEvent = await service.listWithFacts(
        CHAPTER,
        JAKE,
        'evt-quiet',
      );
      expect(quietByEvent.rows.map((r) => [r.id, r.has_transcript])).toEqual([
        ['mtg-quiet', false],
      ]);
      expect('transcript' in quietByEvent.rows[0]).toBe(false);
      expect(quietByEvent.facts.get('mtg-quiet')?.recorded).toBe(false);
    });
  });

  describe("Activity's minutes reads (#5949)", () => {
    it('activityReads names an ended event with any minutes, a draft the caller cannot read included', async () => {
      // The VP's draft on the chapter meeting: the secretary can't read it.
      rows.set(
        'mtg-vp',
        meeting({ id: 'mtg-vp', created_by: VP, status: 'draft' }),
      );
      const reads = await service.activityReads(CHAPTER, SECRETARY, {
        endedEventIds: [CHAPTER_EVENT.id, EXEC_EVENT.id],
        draftLimit: 10,
        notes: false,
      });
      expect([...reads.withMinutes]).toEqual([CHAPTER_EVENT.id]);
    });

    it('activityReads lists only the caller’s drafts they may still read, with their state, from one read', async () => {
      rows.set('mtg-mine', meeting({ id: 'mtg-mine' }));
      // The secretary's own, on an event that no longer invites them.
      events.set(
        'evt-hidden',
        event({
          id: 'evt-hidden',
          others_invited: false,
          required_role_ids: ['role-other'],
        }),
      );
      rows.set(
        'mtg-hidden',
        meeting({ id: 'mtg-hidden', event_id: 'evt-hidden' }),
      );
      // Posted, so no longer a draft; and someone else's draft.
      rows.set('mtg-posted', meeting({ id: 'mtg-posted', status: 'posted' }));
      rows.set('mtg-vp', meeting({ id: 'mtg-vp', created_by: VP }));
      liveRecorders.set('mtg-mine', {
        userId: VP,
        seenAt: new Date().toISOString(),
      });

      const reads = await service.activityReads(CHAPTER, SECRETARY, {
        endedEventIds: [],
        draftLimit: 10,
        notes: false,
      });

      expect(reads.drafts.rows.map((row) => row.id)).toEqual(['mtg-mine']);
      expect(reads.drafts.facts.get('mtg-mine')).toMatchObject({
        started: false,
        recording_by: VP,
      });
      // The drafts' facts came with the one read, not three more.
      expect(repo.readActivityMinutes).toHaveBeenCalledTimes(1);
      expect(repo.readActivityMinutes).toHaveBeenCalledWith(
        CHAPTER,
        SECRETARY,
        expect.objectContaining({ draftLimit: 10, notes: false }),
      );
      expect(repo.findRecordedIds).not.toHaveBeenCalled();
      expect(repo.findWithNotesIds).not.toHaveBeenCalled();
      expect(repo.findLiveRecorders).not.toHaveBeenCalled();
    });

    it('activityReads serves each key the one read returned: marks, facts and note rows', async () => {
      const recorded = meeting({ id: 'mtg-recorded' });
      const noted = meeting({ id: 'mtg-noted' });
      const bare = meeting({ id: 'mtg-bare' });
      const note = {
        meeting_id: 'mtg-theirs',
        chapter_id: CHAPTER,
        user_id: SECRETARY,
        notes: 'mine',
        added_by: VP,
        created_at: '2026-11-01T00:00:00.000Z',
        updated_at: '2026-11-01T00:00:00.000Z',
      };
      repo.readActivityMinutes.mockResolvedValueOnce({
        with_minutes: [CHAPTER_EVENT.id],
        no_minutes: [EXEC_EVENT.id],
        drafts: [recorded, noted, bare],
        recorded: ['mtg-recorded'],
        with_notes: ['mtg-noted'],
        live_recorders: [],
        notes: [note],
      });

      const reads = await service.activityReads(CHAPTER, SECRETARY, {
        endedEventIds: [CHAPTER_EVENT.id, EXEC_EVENT.id],
        draftLimit: 10,
        notes: true,
      });

      expect([...reads.withMinutes]).toEqual([CHAPTER_EVENT.id]);
      expect([...reads.noMinutes]).toEqual([EXEC_EVENT.id]);
      expect(
        reads.drafts.rows.map((row) => [
          row.id,
          reads.drafts.facts.get(row.id)?.started,
          reads.drafts.facts.get(row.id)?.recorded,
        ]),
      ).toEqual([
        ['mtg-recorded', true, true],
        ['mtg-noted', true, false],
        ['mtg-bare', false, false],
      ]);
      expect(reads.drafts.rows).toEqual([recorded, noted, bare]);
      expect(reads.notes).toEqual([note]);
    });

    it('activityReads asks only for recordings heard from within the stale window', async () => {
      rows.set('mtg-live', meeting({ id: 'mtg-live' }));
      rows.set('mtg-stale', meeting({ id: 'mtg-stale' }));
      liveRecorders.set('mtg-live', {
        userId: VP,
        seenAt: new Date().toISOString(),
      });
      // A phone that stopped beating a minute past the window is no longer
      // recording.
      liveRecorders.set('mtg-stale', {
        userId: VP,
        seenAt: new Date(
          Date.now() - LIVE_RECORDING_STALE_MS - 60_000,
        ).toISOString(),
      });
      const before = Date.now();

      const reads = await service.activityReads(CHAPTER, SECRETARY, {
        endedEventIds: [],
        draftLimit: 10,
        notes: false,
      });

      const { liveSince } = repo.readActivityMinutes.mock.calls[0][2];
      expect(Date.parse(liveSince)).toBeGreaterThanOrEqual(
        before - LIVE_RECORDING_STALE_MS,
      );
      expect(Date.parse(liveSince)).toBeLessThanOrEqual(
        Date.now() - LIVE_RECORDING_STALE_MS,
      );
      expect(reads.drafts.facts.get('mtg-live')?.recording_by).toBe(VP);
      expect(reads.drafts.facts.get('mtg-stale')?.recording_by).toBeNull();
    });

    it('activityReads reads no events for series facts Activity never draws', async () => {
      // An editor reads every draft without asking about its event, and this
      // one is an occurrence of a series whose first event isn't read.
      events.set(
        'evt-head',
        event({ id: 'evt-head', recurrence_rule: 'WEEKLY' }),
      );
      events.set(
        'evt-child',
        event({ id: 'evt-child', parent_event_id: 'evt-head' }),
      );
      rows.set(
        'mtg-child',
        meeting({
          id: 'mtg-child',
          event_id: 'evt-child',
          created_by: PRESIDENT,
        }),
      );
      eventService.findVisibleByIds.mockClear();

      const reads = await service.activityReads(CHAPTER, PRESIDENT, {
        endedEventIds: [],
        draftLimit: 10,
        notes: false,
      });

      expect(reads.drafts.rows.map((row) => row.id)).toEqual(['mtg-child']);
      expect(reads.drafts.facts.get('mtg-child')).toMatchObject({
        series_key: null,
        series_rule: null,
      });
      expect(eventService.findVisibleByIds).not.toHaveBeenCalled();
    });
  });

  describe('Standards meetings', () => {
    it('refuses to start one, before anything is stored', async () => {
      await expect(
        service.start(CHAPTER, SECRETARY, {
          meeting_type: 'standards',
          event_id: CHAPTER_EVENT.id,
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
      expect(repo.create).not.toHaveBeenCalled();
      expect(eventService.findById).not.toHaveBeenCalled();
    });

    it('refuses to retype minutes as Standards', async () => {
      rows.set('mtg-1', meeting());
      await expect(
        service.update(CHAPTER, 'mtg-1', SECRETARY, {
          expected_updated_at: meeting().updated_at,
          meeting_type: 'standards',
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
      expect(repo.update).not.toHaveBeenCalled();
    });
  });

  describe('start', () => {
    it('leaves attendees out when the chapter turned that section off', async () => {
      repo.findTemplate.mockResolvedValue({
        chapter_id: CHAPTER,
        sections: ['summary', 'decisions'],
        updated_by: PRESIDENT,
        updated_at: '2026-11-10T00:00:00.000Z',
      });
      const view = await service.start(CHAPTER, SECRETARY, {
        meeting_type: 'chapter',
        event_id: CHAPTER_EVENT.id,
      });
      expect(view.attendees).toBeNull();
      expect(attendance.findByEvent).not.toHaveBeenCalled();
    });

    it('starts a draft for the event, carrying the event notes into the summary', async () => {
      events.set(CHAPTER_EVENT.id, event({ notes: 'Budget passed 30-2.' }));
      const view = await service.start(CHAPTER, SECRETARY, {
        meeting_type: 'chapter',
        event_id: CHAPTER_EVENT.id,
      });
      expect(view.meeting.status).toBe('draft');
      expect(view.content.summary).toBe('Budget passed 30-2.');
      expect(view.attendees).toEqual({
        present: [JAKE],
        late: [VP],
        excused: [PRESIDENT],
      });
      expect(view.can_edit).toBe(true);
    });

    it('refuses a second start without naming minutes the viewer may not read', async () => {
      rows.set('mtg-1', meeting());
      await expect(
        service.start(CHAPTER, VP, {
          meeting_type: 'chapter',
          event_id: CHAPTER_EVENT.id,
        }),
      ).rejects.toMatchObject({
        body: { code: 'meeting.already_started' },
      });
      const refusal = await service
        .start(CHAPTER, VP, {
          meeting_type: 'chapter',
          event_id: CHAPTER_EVENT.id,
        })
        .catch((error: { getResponse(): object }) => error.getResponse());
      expect(refusal).not.toHaveProperty('meeting_id');
    });

    it('refuses an event the officer cannot see', async () => {
      PERMISSIONS['user-chair'] = ['members:view', 'meetings:record'];
      MEMBERS.push(member('user-chair', [MEMBER_ROLE]));
      try {
        await expect(
          service.start(CHAPTER, 'user-chair', {
            meeting_type: 'exec',
            event_id: EXEC_EVENT.id,
          }),
        ).rejects.toBeInstanceOf(NotFoundError);
      } finally {
        MEMBERS.pop();
        delete PERMISSIONS['user-chair'];
      }
    });

    it('makes a quiet event, nobody required, for a meeting that had none', async () => {
      await service.start(CHAPTER, SECRETARY, {
        meeting_type: 'exec',
        new_event: {
          name: 'Exec meeting',
          start_time: '2026-11-11T00:00:00.000Z',
          end_time: '2026-11-11T01:00:00.000Z',
          role_ids: [EXEC_ROLE],
        },
      });
      expect(eventService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          point_value: 0,
          is_mandatory: false,
          others_invited: false,
          optional_role_ids: [EXEC_ROLE],
          silent: true,
        }),
      );
    });

    it('makes the quiet event for an officer who can start minutes but not create events (#4935)', async () => {
      await service.start(CHAPTER, VP, {
        meeting_type: 'chapter',
        new_event: {
          name: 'Chapter meeting',
          start_time: '2026-11-11T00:00:00.000Z',
          end_time: '2026-11-11T01:00:00.000Z',
        },
      });
      expect(eventService.create).toHaveBeenCalledWith(
        expect.objectContaining({ is_mandatory: false, silent: true }),
      );
    });

    it('makes no event for someone who can neither start minutes nor create events', async () => {
      await expect(
        service.start(CHAPTER, JAKE, {
          meeting_type: 'chapter',
          new_event: {
            name: 'Chapter meeting',
            start_time: '2026-11-11T00:00:00.000Z',
            end_time: '2026-11-11T01:00:00.000Z',
          },
        }),
      ).rejects.toBeInstanceOf(NotAllowedError);
      expect(eventService.create).not.toHaveBeenCalled();
    });

    it('refuses a role from another chapter', async () => {
      await expect(
        service.start(CHAPTER, SECRETARY, {
          meeting_type: 'exec',
          new_event: {
            name: 'Exec meeting',
            start_time: '2026-11-11T00:00:00.000Z',
            end_time: '2026-11-11T01:00:00.000Z',
            role_ids: ['role-elsewhere'],
          },
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
    });
  });

  describe('the card sent to a channel (#7285)', () => {
    it('is the posted minutes’ name, day and type, and where they open', async () => {
      rows.set(
        'mtg-1',
        meeting({ status: 'posted', posted_at: '2026-11-10T03:00:00.000Z' }),
      );
      const row = rows.get('mtg-1')!;
      await expect(
        service.channelCardFor(CHAPTER, 'mtg-1', JAKE),
      ).resolves.toEqual({
        meeting_id: 'mtg-1',
        event_id: row.event_id,
        title: row.event_name,
        starts_at: row.event_start_time,
        meeting_type: row.meeting_type,
        other_label: row.other_label,
      });
    });

    it('refuses a draft with the 404 a missing id gets, its author’s too', async () => {
      rows.set('mtg-1', meeting());
      await expect(
        service.channelCardFor(CHAPTER, 'mtg-1', SECRETARY),
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        service.channelCardFor(CHAPTER, 'missing', SECRETARY),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it('refuses posted minutes the sender’s event leaves out', async () => {
      rows.set(
        'mtg-exec',
        meeting({
          id: 'mtg-exec',
          event_id: EXEC_EVENT.id,
          event_name: EXEC_EVENT.name,
          meeting_type: 'exec',
          status: 'posted',
          posted_at: '2026-11-10T03:00:00.000Z',
        }),
      );
      await expect(
        service.channelCardFor(CHAPTER, 'mtg-exec', JAKE),
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        service.channelCardFor(CHAPTER, 'mtg-exec', PRESIDENT),
      ).resolves.toMatchObject({
        meeting_id: 'mtg-exec',
        meeting_type: 'exec',
      });
    });
  });

  describe('who a meeting for everyone leaves out (#8816)', () => {
    const LEFT_OUT = 'user-left-out';
    const ACTIVE = 'user-active';
    const posted = () => {
      rows.set(
        'mtg-1',
        meeting({ status: 'posted', posted_at: '2026-11-10T03:00:00.000Z' }),
      );
    };
    const join = (userId: string, roleIds: string[]) => {
      extraMembers.push(member(userId, roleIds));
      PERMISSIONS[userId] = ['members:view'];
    };

    beforeEach(() => {
      events.set(CHAPTER_EVENT.id, event(newEventAudience()));
      join(ACTIVE, [BASE_ROLE.actives]);
      posted();
    });
    afterEach(() => {
      delete PERMISSIONS[ACTIVE];
      delete PERMISSIONS[LEFT_OUT];
    });

    it.each(LEFT_OUT_OF_EVENTS)(
      'keeps its minutes from %s, at every door',
      async (_who, roleIds) => {
        join(LEFT_OUT, roleIds);
        await expect(service.canRead(CHAPTER, 'mtg-1', LEFT_OUT)).resolves.toBe(
          false,
        );
        await expect(
          service.get(CHAPTER, 'mtg-1', LEFT_OUT),
        ).rejects.toBeInstanceOf(NotFoundError);
        expect(await service.list(CHAPTER, LEFT_OUT)).toEqual([]);
        expect(
          await service.readablePosted(CHAPTER, LEFT_OUT, ['mtg-1']),
        ).toEqual(new Map());
        // Nor are they one of "everyone" an action item goes to.
        const invited = await service.invitedMemberIds(CHAPTER, meeting());
        expect(invited).toContain(ACTIVE);
        expect(invited).not.toContain(LEFT_OUT);
      },
    );

    it('opens them to an active, and to a left-out member the meeting names', async () => {
      await expect(service.canRead(CHAPTER, 'mtg-1', ACTIVE)).resolves.toBe(
        true,
      );
      join(LEFT_OUT, [BASE_ROLE.alumni]);
      events.set(
        CHAPTER_EVENT.id,
        event({ ...newEventAudience(), optional_user_ids: [LEFT_OUT] }),
      );
      await expect(service.canRead(CHAPTER, 'mtg-1', LEFT_OUT)).resolves.toBe(
        true,
      );
    });

    it('still opens an alum those of a meeting from before the switches', async () => {
      join(LEFT_OUT, [BASE_ROLE.alumni]);
      events.set(CHAPTER_EVENT.id, event(olderEventAudience()));
      await expect(service.canRead(CHAPTER, 'mtg-1', LEFT_OUT)).resolves.toBe(
        true,
      );
    });
  });

  describe('the folder decides within the invite (#7889)', () => {
    const NEW = 'user-new';
    const POSTED_AT = '2026-11-10T03:00:00.000Z';
    const newMember = () => ({
      user_id: NEW,
      permissions: new Set(['members:view']),
      role_ids: [NEW_ROLE],
      channel_access: holderOf(member(NEW, [NEW_ROLE])),
    });

    beforeEach(() => {
      extraMembers.push(member(NEW, [NEW_ROLE]));
      PERMISSIONS[NEW] = ['members:view'];
      AUDIENCE.set(NEW, newMember());
      rows.set('mtg-1', meeting({ status: 'posted', posted_at: POSTED_AT }));
      minutesRows.set('mtg-1', {
        meeting_id: 'mtg-1',
        folder: 'Minutes',
        who_can_see: null,
        also_seen_by: null,
      });
      // The Minutes folder closed to Actives and the exec board.
      folders[0] = {
        ...folders[0],
        who_can_see: [`role:${MEMBER_ROLE}`, `role:${EXEC_ROLE}`],
      };
    });
    afterEach(() => {
      delete PERMISSIONS[NEW];
      AUDIENCE.delete(NEW);
    });

    it('keeps chapter minutes from a new member the meeting invites, at every door', async () => {
      await expect(service.canRead(CHAPTER, 'mtg-1', NEW)).resolves.toBe(false);
      await expect(service.get(CHAPTER, 'mtg-1', NEW)).rejects.toBeInstanceOf(
        NotFoundError,
      );
      expect(await service.list(CHAPTER, NEW)).toEqual([]);
      expect(await service.readableAmong(CHAPTER, NEW, ['mtg-1'])).toEqual(
        new Set(),
      );
      expect(await service.readablePosted(CHAPTER, NEW, ['mtg-1'])).toEqual(
        new Map(),
      );
      expect(
        await service.listPostedSince(
          CHAPTER,
          NEW,
          new Date('2026-09-01T00:00:00.000Z'),
          5,
        ),
      ).toEqual([]);
      await expect(
        service.readableByAll(
          CHAPTER,
          ['mtg-1'],
          [audience(JAKE), audience(NEW)],
        ),
      ).resolves.toEqual(new Set());
      // An active, the exec board and the President still read them.
      for (const reader of [JAKE, VP, PRESIDENT]) {
        await expect(service.canRead(CHAPTER, 'mtg-1', reader)).resolves.toBe(
          true,
        );
      }
      await expect(
        service.readableByAll(
          CHAPTER,
          ['mtg-1'],
          [audience(JAKE), audience(VP)],
        ),
      ).resolves.toEqual(new Set(['mtg-1']));
    });

    it('opens one set to new members when it adds them', async () => {
      minutesRows.set('mtg-1', {
        ...minutesRows.get('mtg-1')!,
        also_seen_by: [`role:${NEW_ROLE}`],
      });
      await expect(service.canRead(CHAPTER, 'mtg-1', NEW)).resolves.toBe(true);
      await expect(
        service.readableByAll(CHAPTER, ['mtg-1'], [audience(NEW)]),
      ).resolves.toEqual(new Set(['mtg-1']));
    });

    it('never opens an exec meeting’s minutes past its invite, on an open folder or with readers added', async () => {
      folders[0] = { ...folders[0], who_can_see: null };
      rows.set(
        'mtg-exec',
        meeting({
          id: 'mtg-exec',
          event_id: EXEC_EVENT.id,
          meeting_type: 'exec',
          status: 'posted',
          posted_at: POSTED_AT,
        }),
      );
      minutesRows.set('mtg-exec', {
        meeting_id: 'mtg-exec',
        folder: 'Minutes',
        who_can_see: null,
        also_seen_by: [`role:${MEMBER_ROLE}`],
      });
      await expect(service.canRead(CHAPTER, 'mtg-exec', JAKE)).resolves.toBe(
        false,
      );
      await expect(service.canRead(CHAPTER, 'mtg-exec', VP)).resolves.toBe(
        true,
      );
    });

    it('judges minutes not filed yet by the Minutes folder', async () => {
      minutesRows.clear();
      await expect(service.canRead(CHAPTER, 'mtg-1', NEW)).resolves.toBe(false);
      await expect(service.canRead(CHAPTER, 'mtg-1', JAKE)).resolves.toBe(true);
    });

    it('tells only the members who can read them that minutes are up', async () => {
      rows.set('mtg-1', meeting());
      await service.post(CHAPTER, 'mtg-1', SECRETARY, meeting().updated_at);
      const [, told] = notifyMembers.mock.calls[0];
      expect([...told].sort()).toEqual([JAKE, PRESIDENT, VP].sort());
    });

    it('counts the readers the way the rule reads them, before and after a set adds a group', async () => {
      const before = await service.readers(CHAPTER, 'mtg-1', PRESIDENT);
      expect(before.total).toBe(4);
      expect(before.leaves_out).toBe(false);
      expect(before.folder).toEqual({ id: 'folder-minutes', name: 'Minutes' });
      expect(before.groups).toEqual(
        expect.arrayContaining([
          {
            entry: `role:${MEMBER_ROLE}`,
            label: 'Actives',
            count: 1,
            state: 'on_folder',
          },
          {
            entry: `role:${EXEC_ROLE}`,
            label: 'Exec board',
            count: 3,
            state: 'on_folder',
          },
          {
            entry: `role:${NEW_ROLE}`,
            label: 'New members',
            count: 1,
            state: 'invited_off',
          },
        ]),
      );
      // Each count is who can actually read: the new member can't.
      for (const reader of [SECRETARY, VP, PRESIDENT, JAKE]) {
        await expect(service.canRead(CHAPTER, 'mtg-1', reader)).resolves.toBe(
          true,
        );
      }

      // Posted, the row holds who it adds (set from Documents).
      minutesRows.set('mtg-1', {
        ...minutesRows.get('mtg-1')!,
        also_seen_by: [`role:${NEW_ROLE}`],
      });
      const after = await service.readers(CHAPTER, 'mtg-1', PRESIDENT);
      expect(after.total).toBe(5);
      expect(after.groups).toContainEqual({
        entry: `role:${NEW_ROLE}`,
        label: 'New members',
        count: 1,
        state: 'added',
      });
      await expect(service.canRead(CHAPTER, 'mtg-1', NEW)).resolves.toBe(true);
    });

    it('takes added readers on a draft only, checked and stored lower-cased', async () => {
      await expect(
        service.update(CHAPTER, 'mtg-1', PRESIDENT, {
          expected_updated_at: rows.get('mtg-1')!.updated_at,
          readers_added: [`role:${NEW_ROLE}`],
        }),
      ).rejects.toBeInstanceOf(ConflictError);
      rows.set('mtg-1', meeting());
      const view = await service.update(CHAPTER, 'mtg-1', PRESIDENT, {
        expected_updated_at: rows.get('mtg-1')!.updated_at,
        readers_added: [`role:${NEW_ROLE.toUpperCase()}`],
      });
      expect(view.meeting.readers_added).toEqual([`role:${NEW_ROLE}`]);
    });

    it('counts a meetings:edit holder the meeting doesn’t invite, who can read it', async () => {
      const EDITOR = 'user-editor';
      extraMembers.push(member(EDITOR, []));
      PERMISSIONS[EDITOR] = ['members:view', 'meetings:edit'];
      try {
        rows.set(
          'mtg-exec',
          meeting({
            id: 'mtg-exec',
            event_id: EXEC_EVENT.id,
            meeting_type: 'exec',
            status: 'posted',
            posted_at: POSTED_AT,
          }),
        );
        minutesRows.set('mtg-exec', {
          meeting_id: 'mtg-exec',
          folder: 'Minutes',
          who_can_see: null,
          also_seen_by: null,
        });
        await expect(
          service.canRead(CHAPTER, 'mtg-exec', EDITOR),
        ).resolves.toBe(true);
        // The exec board (3) and the editor; not Jake or the new member.
        const read = await service.readers(CHAPTER, 'mtg-exec', PRESIDENT);
        expect(read.total).toBe(4);
        // Jake is on the folder's list, which can't stand for who reads it.
        expect(read.leaves_out).toBe(true);
      } finally {
        delete PERMISSIONS[EDITOR];
      }
    });

    it('reads the transcript word for word only for an officer who can edit (#9375)', async () => {
      const EDITOR = 'user-editor';
      const FORMER = 'user-former';
      extraMembers.push(member(EDITOR, []), member(FORMER, [MEMBER_ROLE]));
      PERMISSIONS[EDITOR] = ['members:view', 'meetings:edit'];
      PERMISSIONS[FORMER] = ['members:view'];
      const posted = { status: 'posted' as const, posted_at: POSTED_AT };
      rows.set('mtg-1', meeting({ ...posted, created_by: SECRETARY }));
      rows.set(
        'mtg-former',
        meeting({ ...posted, id: 'mtg-former', created_by: FORMER }),
      );
      const whole = async (id: string, viewer: string) =>
        (await service.get(CHAPTER, id, viewer)).reads_whole_transcript;
      try {
        await expect(whole('mtg-1', PRESIDENT)).resolves.toBe(true);
        await expect(whole('mtg-1', EDITOR)).resolves.toBe(true);
        await expect(whole('mtg-1', SECRETARY)).resolves.toBe(true);
        // Another officer who records meetings, and a member.
        await expect(whole('mtg-1', VP)).resolves.toBe(false);
        await expect(whole('mtg-1', JAKE)).resolves.toBe(false);
        // Started these, and has since handed the role on.
        await expect(whole('mtg-former', FORMER)).resolves.toBe(false);
      } finally {
        delete PERMISSIONS[EDITOR];
        delete PERMISSIONS[FORMER];
      }
    });

    it('gives "everyone" on an action item only the invitees who can read the minutes', async () => {
      const ids = await service.invitedMemberIds(CHAPTER, rows.get('mtg-1')!);
      expect(ids).not.toContain(NEW);
      expect(ids).toContain(JAKE);
    });

    it('refuses an added reader that is not one of the chapter’s roles or tiers', async () => {
      rows.set('mtg-1', meeting());
      await expect(
        service.update(CHAPTER, 'mtg-1', PRESIDENT, {
          expected_updated_at: rows.get('mtg-1')!.updated_at,
          readers_added: ['role:not-here'],
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
    });

    it('counts a draft by the folder it will be filed in, with what it adds', async () => {
      rows.set('mtg-1', meeting({ readers_added: [`role:${NEW_ROLE}`] }));
      minutesRows.clear();
      const draft = await service.readers(CHAPTER, 'mtg-1', SECRETARY);
      expect(draft.folder).toEqual({ id: 'folder-minutes', name: 'Minutes' });
      expect(draft.readers_added).toEqual([`role:${NEW_ROLE}`]);
      expect(draft.total).toBe(5);
    });
  });

  describe('who can read minutes', () => {
    it('keeps a draft to its author and officers who can edit any minutes', async () => {
      rows.set('mtg-1', meeting());
      await expect(service.canRead(CHAPTER, 'mtg-1', SECRETARY)).resolves.toBe(
        true,
      );
      await expect(service.canRead(CHAPTER, 'mtg-1', PRESIDENT)).resolves.toBe(
        true,
      );
      await expect(service.canRead(CHAPTER, 'mtg-1', VP)).resolves.toBe(false);
      await expect(service.canRead(CHAPTER, 'mtg-1', JAKE)).resolves.toBe(
        false,
      );
      await expect(service.get(CHAPTER, 'mtg-1', JAKE)).rejects.toBeInstanceOf(
        NotFoundError,
      );
      expect(await service.list(CHAPTER, JAKE)).toEqual([]);
    });

    it('lets everyone the event invites read posted minutes', async () => {
      rows.set(
        'mtg-1',
        meeting({ status: 'posted', posted_at: '2026-11-10T03:00:00.000Z' }),
      );
      await expect(service.canRead(CHAPTER, 'mtg-1', JAKE)).resolves.toBe(true);
      const view = await service.get(CHAPTER, 'mtg-1', JAKE);
      expect(view.can_edit).toBe(false);
      expect(view.can_delete).toBe(false);
      expect((await service.list(CHAPTER, JAKE)).map((row) => row.id)).toEqual([
        'mtg-1',
      ]);
    });

    it('reads every posted set for a search, past what the list stops at', async () => {
      // Two start together, either side of where the first read ends.
      for (let n = 0; n <= MEETING_LIST_LIMIT + 1; n++) {
        const day = n < MEETING_LIST_LIMIT ? n : n - 1;
        rows.set(
          `old-${n}`,
          meeting({
            id: `old-${n}`,
            status: 'posted',
            event_start_time: new Date(
              Date.UTC(2026, 10, 9) - day * 86_400_000,
            ).toISOString(),
          }),
        );
      }
      rows.set('draft', meeting({ id: 'draft' }));
      const read = await service.listAllPosted(CHAPTER, JAKE);
      expect(new Set(read.map((row) => row.id)).size).toBe(
        MEETING_LIST_LIMIT + 2,
      );
      expect(read).toHaveLength(MEETING_LIST_LIMIT + 2);
      expect(await service.list(CHAPTER, JAKE)).toHaveLength(
        MEETING_LIST_LIMIT - 1,
      );
    });

    it('never opens an Exec meeting’s minutes to a member the event leaves out', async () => {
      rows.set(
        'mtg-exec',
        meeting({
          id: 'mtg-exec',
          event_id: EXEC_EVENT.id,
          event_name: EXEC_EVENT.name,
          meeting_type: 'exec',
          status: 'posted',
          posted_at: '2026-11-10T03:00:00.000Z',
        }),
      );
      await expect(
        service.get(CHAPTER, 'mtg-exec', JAKE),
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(service.canRead(CHAPTER, 'mtg-exec', JAKE)).resolves.toBe(
        false,
      );
      expect(await service.list(CHAPTER, JAKE)).toEqual([]);
      // The narrow read of recent posted minutes holds the same rule.
      const since = new Date('2026-09-01T00:00:00.000Z');
      expect(await service.listPostedSince(CHAPTER, JAKE, since, 5)).toEqual(
        [],
      );
      expect(
        (await service.listPostedSince(CHAPTER, PRESIDENT, since, 5)).map(
          (row) => row.id,
        ),
      ).toEqual(['mtg-exec']);
      expect(repo.findPostedSince).toHaveBeenLastCalledWith(
        CHAPTER,
        since.toISOString(),
        5,
      );
      // So does the read of earlier minutes a draft's background uses (#5477).
      const before = '2026-12-01T00:00:00.000Z';
      expect(
        await service.listPostedBefore(CHAPTER, JAKE, before, 'exec', 5),
      ).toEqual([]);
      expect(
        (
          await service.listPostedBefore(CHAPTER, PRESIDENT, before, 'exec', 5)
        ).map((row) => row.id),
      ).toEqual(['mtg-exec']);
      expect(repo.findPostedBefore).toHaveBeenLastCalledWith(
        CHAPTER,
        before,
        'exec',
        5,
      );
      // And the one that reads every posted set, for a search.
      expect(await service.listAllPosted(CHAPTER, JAKE)).toEqual([]);
      expect(
        (await service.listAllPosted(CHAPTER, PRESIDENT)).map((row) => row.id),
      ).toEqual(['mtg-exec']);
      // Nor can he learn it exists by trying to change or delete it.
      await expect(
        service.update(CHAPTER, 'mtg-exec', JAKE, {
          expected_updated_at: meeting().updated_at,
        }),
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        service.delete(CHAPTER, 'mtg-exec', JAKE),
      ).rejects.toBeInstanceOf(NotFoundError);
      // The exec board reads them.
      await expect(service.canRead(CHAPTER, 'mtg-exec', VP)).resolves.toBe(
        true,
      );
    });

    it('answers for a list of minutes by the same rule as one at a time', async () => {
      const posted = {
        status: 'posted' as const,
        posted_at: '2026-11-10T03:00:00.000Z',
      };
      rows.set('mtg-1', meeting(posted));
      rows.set(
        'mtg-exec',
        meeting({
          id: 'mtg-exec',
          event_id: EXEC_EVENT.id,
          event_name: EXEC_EVENT.name,
          meeting_type: 'exec',
          ...posted,
        }),
      );
      rows.set('mtg-draft', meeting({ id: 'mtg-draft' }));
      rows.set(
        'mtg-orphan',
        meeting({ id: 'mtg-orphan', event_id: null, ...posted }),
      );
      const ids = ['mtg-1', 'mtg-exec', 'mtg-draft', 'mtg-orphan', 'missing'];
      for (const viewer of [JAKE, VP, SECRETARY, PRESIDENT]) {
        const one = new Set<string>();
        for (const id of ids) {
          if (await service.canRead(CHAPTER, id, viewer)) one.add(id);
        }
        await expect(
          service.readableAmong(CHAPTER, viewer, ids),
        ).resolves.toEqual(one);
      }
      await expect(service.readableAmong(CHAPTER, JAKE, ids)).resolves.toEqual(
        new Set(['mtg-1']),
      );
    });

    it('answers for a whole audience by the same rule as each member alone', async () => {
      // What posting a Frapp Intelligence answer to a channel asks (#4713): could
      // everyone who reads the channel open these minutes.
      const posted = {
        status: 'posted' as const,
        posted_at: '2026-11-10T03:00:00.000Z',
      };
      rows.set('mtg-1', meeting(posted));
      rows.set(
        'mtg-exec',
        meeting({
          id: 'mtg-exec',
          event_id: EXEC_EVENT.id,
          event_name: EXEC_EVENT.name,
          meeting_type: 'exec',
          ...posted,
        }),
      );
      rows.set('mtg-draft', meeting({ id: 'mtg-draft' }));
      rows.set(
        'mtg-orphan',
        meeting({ id: 'mtg-orphan', event_id: null, ...posted }),
      );
      const ids = ['mtg-1', 'mtg-exec', 'mtg-draft', 'mtg-orphan', 'missing'];
      for (const viewers of [
        [JAKE],
        [VP, SECRETARY],
        [PRESIDENT],
        [JAKE, VP, SECRETARY, PRESIDENT],
        [SECRETARY],
      ]) {
        const each = await Promise.all(
          viewers.map((viewer) => service.readableAmong(CHAPTER, viewer, ids)),
        );
        const all = new Set(
          ids.filter((id) => each.every((readable) => readable.has(id))),
        );
        await expect(
          service.readableByAll(CHAPTER, ids, viewers.map(audience)),
        ).resolves.toEqual(all);
      }
      // The whole chapter reads only the posted chapter minutes; the exec
      // board reads its own as well.
      await expect(
        service.readableByAll(
          CHAPTER,
          ids,
          [JAKE, VP, SECRETARY, PRESIDENT].map(audience),
        ),
      ).resolves.toEqual(new Set(['mtg-1']));
      await expect(
        service.readableByAll(CHAPTER, ids, [VP, SECRETARY].map(audience)),
      ).resolves.toEqual(new Set(['mtg-1', 'mtg-exec']));
    });

    it('an editor of minutes reads every one, whatever its event, in the whole-audience check too', async () => {
      // `meetings:edit` without `*`: the branch no fixture member walks.
      const posted = {
        status: 'posted' as const,
        posted_at: '2026-11-10T03:00:00.000Z',
      };
      rows.set(
        'mtg-exec',
        meeting({
          id: 'mtg-exec',
          event_id: EXEC_EVENT.id,
          meeting_type: 'exec',
          ...posted,
        }),
      );
      rows.set(
        'mtg-orphan',
        meeting({ id: 'mtg-orphan', event_id: null, ...posted }),
      );
      const editor = {
        user_id: 'user-editor',
        permissions: new Set(['members:view', 'meetings:edit']),
        role_ids: [],
        channel_access: holderOf(null),
      };
      const ids = ['mtg-exec', 'mtg-orphan'];
      await expect(
        service.readableByAll(CHAPTER, ids, [editor]),
      ).resolves.toEqual(new Set(ids));
      // One reader who is not an editor and not invited closes both.
      await expect(
        service.readableByAll(CHAPTER, ids, [editor, audience(JAKE)]),
      ).resolves.toEqual(new Set());
    });

    it('follows the event when its audience changes', async () => {
      rows.set(
        'mtg-1',
        meeting({ status: 'posted', posted_at: '2026-11-10T03:00:00.000Z' }),
      );
      events.set(
        CHAPTER_EVENT.id,
        event({ others_invited: false, required_role_ids: [EXEC_ROLE] }),
      );
      await expect(service.canRead(CHAPTER, 'mtg-1', JAKE)).resolves.toBe(
        false,
      );
    });

    it('shows minutes whose event was deleted only to officers who can edit minutes', async () => {
      rows.set(
        'mtg-1',
        meeting({
          event_id: null,
          status: 'posted',
          posted_at: '2026-11-10T03:00:00.000Z',
        }),
      );
      await expect(service.canRead(CHAPTER, 'mtg-1', JAKE)).resolves.toBe(
        false,
      );
      const view = await service.get(CHAPTER, 'mtg-1', PRESIDENT);
      expect(view.attendees).toBeNull();
      expect(view.event_end_time).toBeNull();
    });

    it('is false for an id that is not there', async () => {
      await expect(service.canRead(CHAPTER, 'nope', PRESIDENT)).resolves.toBe(
        false,
      );
    });
  });

  // What Documents asks for a row that files a meeting's minutes (#5949):
  // the same rule as every other door, for posted minutes only.
  describe('readablePosted (#5949)', () => {
    const posted = (over: Partial<Meeting> = {}) =>
      meeting({
        status: 'posted',
        posted_at: '2026-11-10T03:00:00.000Z',
        ...over,
      });
    const exec = () =>
      posted({
        id: 'mtg-exec',
        event_id: EXEC_EVENT.id,
        event_name: EXEC_EVENT.name,
        meeting_type: 'exec',
      });

    it('answers a member only the posted minutes their events invite them to', async () => {
      rows.set('mtg-1', posted());
      rows.set('mtg-exec', exec());

      const jake = await service.readablePosted(CHAPTER, JAKE, [
        'mtg-1',
        'mtg-exec',
        'no-such-minutes',
      ]);
      expect([...jake.keys()]).toEqual(['mtg-1']);

      const president = await service.readablePosted(CHAPTER, PRESIDENT, [
        'mtg-1',
        'mtg-exec',
      ]);
      expect([...president.keys()].sort()).toEqual(['mtg-1', 'mtg-exec']);
    });

    it('never answers a draft, its author included: only posted minutes are filed', async () => {
      rows.set('mtg-1', meeting());
      await expect(
        service.readablePosted(CHAPTER, SECRETARY, ['mtg-1']),
      ).resolves.toEqual(new Map());
      await expect(
        service.readablePosted(CHAPTER, PRESIDENT, ['mtg-1']),
      ).resolves.toEqual(new Map());
    });

    it('keeps posted minutes whose event is gone to officers who can edit any minutes', async () => {
      rows.set('mtg-1', posted({ event_id: null }));
      await expect(
        service.readablePosted(CHAPTER, JAKE, ['mtg-1']),
      ).resolves.toEqual(new Map());
      expect(
        (await service.readablePosted(CHAPTER, PRESIDENT, ['mtg-1'])).has(
          'mtg-1',
        ),
      ).toBe(true);
    });

    it('carries what the row shows: the name, the start, the counts and the gist', async () => {
      rows.set(
        'mtg-1',
        posted({
          transcript: 'Speaker 1: hello',
          content: {
            ...EMPTY_MEETING_CONTENT,
            tldr: '- Dues are due Friday\n- Formal is December 4',
            decisions: [{ text: 'Raise dues', vote: null }],
            action_items: [
              { text: 'Email the roster', owner_user_id: null, due_date: null },
              { text: 'Book it', owner_user_id: null, due_date: null },
            ],
          },
        }),
      );
      const facts = (
        await service.readablePosted(CHAPTER, JAKE, ['mtg-1'])
      ).get('mtg-1');
      expect(facts).toEqual({
        meeting_id: 'mtg-1',
        event_name: rows.get('mtg-1')?.event_name,
        event_start_time: rows.get('mtg-1')?.event_start_time,
        meeting_type: 'chapter',
        other_label: null,
        decision_count: 1,
        action_item_count: 2,
        recorded: true,
        gist: 'Dues are due Friday',
        in_short: ['Dues are due Friday', 'Formal is December 4'],
        decided: ['Raise dues'],
      });
    });
  });

  describe('update', () => {
    beforeEach(() => rows.set('mtg-1', meeting()));

    it('merges the sections sent onto the ones stored', async () => {
      const first = await service.update(CHAPTER, 'mtg-1', SECRETARY, {
        expected_updated_at: meeting().updated_at,
        content: { summary: 'Recruitment plan approved.' },
      });
      const second = await service.update(CHAPTER, 'mtg-1', SECRETARY, {
        expected_updated_at: first.meeting.updated_at,
        content: {
          action_items: [
            { text: 'Book the bus', owner_user_id: JAKE, due_date: null },
            { text: 'Find a caterer', owner_user_id: null, due_date: null },
          ],
        },
      });
      expect(second.content.summary).toBe('Recruitment plan approved.');
      expect(second.content.action_items).toHaveLength(2);
    });

    it('keeps an action item’s details through a save that leaves them out, and clears them on null (Paul, 2026-12-01)', async () => {
      const first = await service.update(CHAPTER, 'mtg-1', SECRETARY, {
        expected_updated_at: meeting().updated_at,
        content: {
          action_items: [
            {
              text: 'Send the two reimbursement items to Mark Holloway.',
              details: 'Ben paid cash and has no invoice.',
              owner_user_id: null,
              due_date: null,
            },
          ],
        },
      });
      // An older phone build's save, which doesn't know the field.
      const second = await service.update(CHAPTER, 'mtg-1', SECRETARY, {
        expected_updated_at: first.meeting.updated_at,
        content: {
          action_items: [
            {
              text: 'Send the two reimbursement items to Mark Holloway.',
              owner_user_id: JAKE,
              due_date: null,
            },
          ],
        },
      });
      expect(second.content.action_items[0]?.details).toBe(
        'Ben paid cash and has no invoice.',
      );
      // A draft asked for again that says nothing more clears them.
      const third = await service.update(CHAPTER, 'mtg-1', SECRETARY, {
        expected_updated_at: second.meeting.updated_at,
        content: {
          action_items: [
            {
              text: 'Send the two reimbursement items to Mark Holloway.',
              details: null,
              owner_user_id: JAKE,
              due_date: null,
            },
          ],
        },
      });
      expect(third.content.action_items[0]?.details).toBeUndefined();
    });

    describe('tabled items (#5522)', () => {
      const FIRST = '2026-11-03T23:00:00.000Z';
      const tabled = (text: string, first: string | null, times = 1) => ({
        text,
        first_meeting_id: first,
        first_start_time: first ? FIRST : null,
        times,
      });

      it('stores them, and keeps them when a save leaves them out', async () => {
        const first = await service.update(CHAPTER, 'mtg-1', SECRETARY, {
          expected_updated_at: meeting().updated_at,
          content: { tabled: [tabled('Formal budget', null)] },
        });
        expect(first.content.tabled).toEqual([tabled('Formal budget', null)]);
        const second = await service.update(CHAPTER, 'mtg-1', SECRETARY, {
          expected_updated_at: first.meeting.updated_at,
          content: { summary: 'Budget came up.' },
        });
        expect(second.content.tabled).toEqual([tabled('Formal budget', null)]);
      });

      it('keeps what the agenda marked Tabled, and drops it once un-marked (#6478)', async () => {
        events.set(CHAPTER_EVENT.id, {
          ...CHAPTER_EVENT,
          agenda: [
            { id: 'a1', text: 'Formal budget', done: false, tabled: true },
            { id: 'a2', text: 'Rush', done: true },
          ],
        });
        const row = { ...tabled('Formal budget', null), agenda_item_id: 'a1' };
        // Read before any save: the minutes already list it.
        const read = await service.update(CHAPTER, 'mtg-1', SECRETARY, {
          expected_updated_at: meeting().updated_at,
          content: { summary: 'Budget came up.' },
        });
        expect(read.content.tabled).toEqual([row]);
        // A hand-edit that leaves it out gets it back.
        const saved = await service.update(CHAPTER, 'mtg-1', SECRETARY, {
          expected_updated_at: read.meeting.updated_at,
          content: { tabled: [tabled('Dues', null)] },
        });
        expect(saved.content.tabled).toEqual([tabled('Dues', null), row]);
        // Un-marked on the agenda, it comes off; the hand-tabled one stays.
        events.set(CHAPTER_EVENT.id, {
          ...CHAPTER_EVENT,
          agenda: [{ id: 'a1', text: 'Formal budget', done: false }],
        });
        const after = await service.update(CHAPTER, 'mtg-1', SECRETARY, {
          expected_updated_at: saved.meeting.updated_at,
          content: { summary: 'Budget came up again.' },
        });
        expect(after.content.tabled).toEqual([tabled('Dues', null)]);
      });

      it("posts with the agenda's marks, and a later mark leaves posted minutes alone (#6478)", async () => {
        events.set(CHAPTER_EVENT.id, {
          ...CHAPTER_EVENT,
          agenda: [
            { id: 'a1', text: 'Formal budget', done: false, tabled: true },
          ],
        });
        const posted = await service.post(
          CHAPTER,
          'mtg-1',
          SECRETARY,
          meeting().updated_at,
        );
        const row = { ...tabled('Formal budget', null), agenda_item_id: 'a1' };
        expect(posted.content.tabled).toEqual([row]);
        expect(rows.get('mtg-1')?.content).toMatchObject({ tabled: [row] });
        // Un-marked a week later: the posted record still says it.
        events.set(CHAPTER_EVENT.id, {
          ...CHAPTER_EVENT,
          agenda: [{ id: 'a1', text: 'Formal budget', done: false }],
        });
        const read = await service.get(CHAPTER, 'mtg-1', SECRETARY);
        expect(read.content.tabled).toEqual([row]);
      });

      it('keeps a carried item’s first date and count when a draft lists it again', async () => {
        const EARLIER = '0a000000-0000-4000-8000-000000000001';
        rows.set(EARLIER, meeting({ id: EARLIER }));
        const carried = await service.update(CHAPTER, 'mtg-1', SECRETARY, {
          expected_updated_at: meeting().updated_at,
          content: { tabled: [tabled('Rush shirts', EARLIER, 2)] },
        });
        const redrafted = await service.update(CHAPTER, 'mtg-1', SECRETARY, {
          expected_updated_at: carried.meeting.updated_at,
          content: {
            tabled: [
              // The same matter however it ends (#5534's shared key).
              tabled('rush shirts.', null),
              tabled('Formal budget', null),
            ],
          },
        });
        expect(redrafted.content.tabled).toEqual([
          tabled('rush shirts.', EARLIER, 2),
          tabled('Formal budget', null),
        ]);
      });

      it('drops where it came from when those minutes aren’t this chapter’s, or are gone (#5534)', async () => {
        // Not refused: an agenda item can carry minutes deleted since, and a
        // draft that tables it again must still save.
        const saved = await service.update(CHAPTER, 'mtg-1', SECRETARY, {
          expected_updated_at: meeting().updated_at,
          content: {
            tabled: [
              tabled(
                'Formal budget',
                '99999999-9999-4999-8999-999999999999',
                2,
              ),
            ],
          },
        });
        expect(saved.content.tabled).toEqual([
          {
            text: 'Formal budget',
            first_meeting_id: null,
            first_start_time: null,
            times: 2,
          },
        ]);
      });

      it('refuses a first date it couldn’t read back', async () => {
        await expect(
          service.update(CHAPTER, 'mtg-1', SECRETARY, {
            expected_updated_at: meeting().updated_at,
            content: {
              tabled: [
                {
                  ...tabled('Formal budget', null),
                  first_start_time: '2026-11-03',
                },
              ],
            },
          }),
        ).rejects.toBeInstanceOf(InvalidInputError);
      });
    });

    it('saves the TL;DR, and keeps it when a save leaves it out (#5523)', async () => {
      const first = await service.update(CHAPTER, 'mtg-1', SECRETARY, {
        expected_updated_at: meeting().updated_at,
        content: { tldr: '- Pay dues by Friday' },
      });
      expect(first.content.tldr).toBe('- Pay dues by Friday');
      const second = await service.update(CHAPTER, 'mtg-1', SECRETARY, {
        expected_updated_at: first.meeting.updated_at,
        content: { summary: 'Dues came up.' },
      });
      expect(second.content.tldr).toBe('- Pay dues by Friday');
    });

    it('saves the dates coming up soonest first, and a decision’s headline (#5562)', async () => {
      const saved = await service.update(CHAPTER, 'mtg-1', SECRETARY, {
        expected_updated_at: meeting().updated_at,
        content: {
          dates: [
            { date: '2026-12-15', text: 'Next leadership meeting' },
            { date: '2026-11-28', text: 'Officer installation' },
          ],
          decisions: [
            {
              text: 'Officer installation will be at chapter on November 28.',
              headline: 'Officer installation on November 28',
              vote: null,
            },
          ],
        },
      });
      expect(saved.content.dates.map((item) => item.date)).toEqual([
        '2026-11-28',
        '2026-12-15',
      ]);
      expect(saved.content.decisions[0].headline).toBe(
        'Officer installation on November 28',
      );
    });

    it('refuses a save over newer minutes', async () => {
      await expect(
        service.update(CHAPTER, 'mtg-1', SECRETARY, {
          expected_updated_at: '2026-01-01T00:00:00.000Z',
          content: { summary: 'Mine' },
        }),
      ).rejects.toMatchObject({ body: { code: 'meeting.stale' } });
    });

    it('refuses an owner who is not in the chapter', async () => {
      await expect(
        service.update(CHAPTER, 'mtg-1', SECRETARY, {
          expected_updated_at: meeting().updated_at,
          content: {
            action_items: [
              {
                text: 'Book the bus',
                owner_user_id: 'user-stranger',
                due_date: null,
              },
            ],
          },
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
    });

    it('lets another recorder see nothing and change nothing in a draft that is not theirs', async () => {
      await expect(
        service.update(CHAPTER, 'mtg-1', VP, {
          expected_updated_at: meeting().updated_at,
        }),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it('tells a reader of posted minutes they cannot change them', async () => {
      rows.set(
        'mtg-1',
        meeting({ status: 'posted', posted_at: '2026-11-10T03:00:00.000Z' }),
      );
      await expect(
        service.update(CHAPTER, 'mtg-1', JAKE, {
          expected_updated_at: meeting().updated_at,
        }),
      ).rejects.toBeInstanceOf(NotAllowedError);
    });

    it('lets the president edit anyone’s minutes', async () => {
      const view = await service.update(CHAPTER, 'mtg-1', PRESIDENT, {
        expected_updated_at: meeting().updated_at,
        meeting_type: 'other',
        other_label: ' Alumni board ',
      });
      expect(view.meeting.other_label).toBe('Alumni board');
      expect(view.meeting.updated_by).toBe(PRESIDENT);
    });
  });

  describe('post', () => {
    it('posts once and tells the event’s audience, never the poster', async () => {
      rows.set('mtg-1', meeting());
      const view = await service.post(
        CHAPTER,
        'mtg-1',
        SECRETARY,
        meeting().updated_at,
      );
      expect(view.meeting.status).toBe('posted');
      expect(view.meeting.posted_by).toBe(SECRETARY);
      expect(notifyMembers).toHaveBeenCalledTimes(1);
      const [, audience, payload] = notifyMembers.mock.calls[0];
      expect([...audience].sort()).toEqual([JAKE, PRESIDENT, VP].sort());
      expect(payload.data).toEqual({
        target: {
          screen: 'events',
          eventId: CHAPTER_EVENT.id,
          meetingId: 'mtg-1',
        },
      });

      // Posting again tells nobody again.
      await service.post(CHAPTER, 'mtg-1', SECRETARY, view.meeting.updated_at);
      expect(notifyMembers).toHaveBeenCalledTimes(1);
    });

    it('tells the members who were at the meeting that a recording was uploaded, linking the event and not the draft', async () => {
      const draft = meeting();
      const told = await service.notifyRecordingUploaded(
        CHAPTER,
        draft,
        SECRETARY,
        {
          title: 'Meeting recording uploaded',
          body: 'A recording was uploaded.',
        },
      );
      // Present and late; not the excused, the absent or the uploader.
      const [, audience, payload] = notifyMembers.mock.calls[0];
      expect([...audience].sort()).toEqual(
        [JAKE, VP].filter((id) => id !== SECRETARY).sort(),
      );
      expect(told).toBe(audience.length);
      expect(payload.title).toBe('Meeting recording uploaded');
      // The minutes are a draft the members cannot open.
      expect(payload.data).toEqual({
        target: { screen: 'events', eventId: CHAPTER_EVENT.id },
      });
    });

    it('tells the members the event invites when nobody checked in', async () => {
      attendance.findByEvent.mockResolvedValue([]);
      await service.notifyRecordingUploaded(CHAPTER, meeting(), SECRETARY, {
        title: 't',
        body: 'b',
      });
      const [, audience] = notifyMembers.mock.calls[0];
      expect([...audience].sort()).toEqual([JAKE, PRESIDENT, VP].sort());
    });

    it('tells only the members an Exec meeting invites', async () => {
      rows.set(
        'mtg-exec',
        meeting({
          id: 'mtg-exec',
          event_id: EXEC_EVENT.id,
          meeting_type: 'exec',
        }),
      );
      await service.post(CHAPTER, 'mtg-exec', SECRETARY, meeting().updated_at);
      const [, audience] = notifyMembers.mock.calls[0];
      expect(audience).not.toContain(JAKE);
    });
  });

  describe('who an action item is for (#6449)', () => {
    const SAM = '00000000-0000-4000-8000-00000000000b';
    const line = (over: Record<string, unknown>) => ({
      text: 'Sweep the porch',
      owner_user_id: null,
      due_date: null,
      ...over,
    });
    const save = (
      items: Record<string, unknown>[],
      at = meeting().updated_at,
    ) =>
      service.update(CHAPTER, 'mtg-1', SECRETARY, {
        expected_updated_at: at,
        content: { action_items: items as never },
      });

    it('saves several named members or everyone invited on a draft item, and reads them back', async () => {
      rows.set('mtg-1', meeting());
      MEMBERS.push(member(SAM, [MEMBER_ROLE]));
      try {
        const view = await save([
          line({ assignee_ids: [JAKE, SAM] }),
          line({ text: 'Submit your housing form', audience: 'invited' }),
        ]);
        expect(view.content.action_items).toEqual([
          line({ assignee_ids: [JAKE, SAM] }),
          line({ text: 'Submit your housing form', audience: 'invited' }),
        ]);
      } finally {
        MEMBERS.pop();
      }
    });

    it('stores a list of one as the item’s owner', async () => {
      rows.set('mtg-1', meeting());
      const view = await save([line({ assignee_ids: [JAKE] })]);
      expect(view.content.action_items).toEqual([
        line({ owner_user_id: JAKE }),
      ]);
    });

    it('refuses an item sent for several members and for everyone invited at once', async () => {
      rows.set('mtg-1', meeting());
      await expect(
        save([line({ assignee_ids: [JAKE], audience: 'invited' })]),
      ).rejects.toMatchObject({
        body: { code: 'meeting.action_item.who' },
      });
    });

    it('takes an owner picked in an editor that sends back every field it read: the owner replaces the wider who, and the save is not refused', async () => {
      rows.set('mtg-1', meeting());
      const first = await save([line({ audience: 'invited' })]);
      // Today's web and phone editors: `{ ...item, owner_user_id }`.
      const second = await save(
        [{ ...first.content.action_items[0], owner_user_id: JAKE }],
        first.meeting.updated_at,
      );
      expect(second.content.action_items).toEqual([
        line({ owner_user_id: JAKE }),
      ]);
    });

    it('refuses a named member who is not in the chapter', async () => {
      rows.set('mtg-1', meeting());
      await expect(
        save([line({ assignee_ids: [JAKE, SAM] })]),
      ).rejects.toBeInstanceOf(InvalidInputError);
    });

    it('keeps the wider who through a save from a build that sends the owner alone, until that build names an owner', async () => {
      rows.set('mtg-1', meeting());
      const first = await save([line({ audience: 'invited' })]);
      const second = await save(
        [line({ due_date: '2026-12-04' })],
        first.meeting.updated_at,
      );
      expect(second.content.action_items).toEqual([
        line({ due_date: '2026-12-04', audience: 'invited' }),
      ]);
      const third = await save(
        [line({ owner_user_id: JAKE })],
        second.meeting.updated_at,
      );
      expect(third.content.action_items).toEqual([
        line({ owner_user_id: JAKE }),
      ]);
    });
  });

  describe('post with tasks (#6449)', () => {
    it('tells the listeners a post asked for tasks, with the chapter’s modules, and not otherwise', async () => {
      const seen: unknown[] = [];
      service.onPostedMinutesSaved(async (_saved, change) => {
        seen.push(change);
      });
      rows.set('mtg-1', meeting());
      rows.set(
        'mtg-exec',
        meeting({ id: 'mtg-exec', event_id: EXEC_EVENT.id }),
      );
      await service.post(CHAPTER, 'mtg-1', SECRETARY, meeting().updated_at, {
        tasks: { enabledModules: { tasks: true } },
      });
      await service.post(CHAPTER, 'mtg-exec', SECRETARY, meeting().updated_at, {
        messages: true,
      });
      expect(seen).toEqual([
        {
          reason: 'posted',
          actorId: SECRETARY,
          tasks: { enabledModules: { tasks: true } },
        },
        { reason: 'posted', actorId: SECRETARY, messages: true },
      ]);
    });

    it('reads everyone the meeting invites, the poster included', async () => {
      await expect(
        service.invitedMemberIds(CHAPTER, meeting()),
      ).resolves.toEqual([SECRETARY, VP, PRESIDENT, JAKE]);
      await expect(
        service.invitedMemberIds(
          CHAPTER,
          meeting({ id: 'mtg-exec', event_id: EXEC_EVENT.id }),
        ),
      ).resolves.toEqual([SECRETARY, VP, PRESIDENT]);
    });

    it('reads the same for minutes named by id, and nobody for minutes that are gone (#6631)', async () => {
      rows.set('mtg-1', meeting());
      await expect(
        service.invitedMemberIdsOf(CHAPTER, 'mtg-1'),
      ).resolves.toEqual([SECRETARY, VP, PRESIDENT, JAKE]);
      await expect(
        service.invitedMemberIdsOf(CHAPTER, 'mtg-gone'),
      ).resolves.toEqual([]);
    });

    it('reads nobody for minutes with no meeting', async () => {
      await expect(
        service.invitedMemberIds(CHAPTER, meeting({ event_id: null })),
      ).resolves.toEqual([]);
    });
  });

  describe('onPostedMinutesSaved (#4313)', () => {
    it('runs when minutes post and on each later save of their sections, never for a draft', async () => {
      const seen: string[] = [];
      service.onPostedMinutesSaved(async (saved, change) => {
        seen.push(`${change.reason}:${change.actorId}:${saved.status}`);
      });
      rows.set('mtg-1', meeting());

      const draft = await service.update(CHAPTER, 'mtg-1', SECRETARY, {
        expected_updated_at: meeting().updated_at,
        content: { summary: 'Still writing.' },
      });
      expect(seen).toEqual([]);

      const posted = await service.post(
        CHAPTER,
        'mtg-1',
        SECRETARY,
        draft.meeting.updated_at,
      );
      // Posting again is not a save.
      await service.post(
        CHAPTER,
        'mtg-1',
        SECRETARY,
        posted.meeting.updated_at,
      );
      const edited = await service.update(CHAPTER, 'mtg-1', PRESIDENT, {
        expected_updated_at: posted.meeting.updated_at,
        content: { action_items: [] },
      });
      // A new label is not a change to what the minutes say.
      await service.update(CHAPTER, 'mtg-1', PRESIDENT, {
        expected_updated_at: edited.meeting.updated_at,
        meeting_type: 'other',
        other_label: 'Alumni board',
      });

      expect(seen).toEqual([
        `posted:${SECRETARY}:posted`,
        `edited:${PRESIDENT}:posted`,
      ]);
    });

    it('never fails the post when a follow-up does', async () => {
      service.onPostedMinutesSaved(async () => {
        throw new Error('suggestions are down');
      });
      rows.set('mtg-1', meeting());
      const view = await service.post(
        CHAPTER,
        'mtg-1',
        SECRETARY,
        meeting().updated_at,
      );
      expect(view.meeting.status).toBe('posted');
    });
  });

  describe('delete', () => {
    it('lets the author throw away their own draft', async () => {
      rows.set('mtg-1', meeting());
      await service.delete(CHAPTER, 'mtg-1', SECRETARY);
      expect(rows.has('mtg-1')).toBe(false);
    });

    it("keeps another officer's draft out of reach of one who only records", async () => {
      rows.set('mtg-1', meeting());
      await expect(service.delete(CHAPTER, 'mtg-1', VP)).rejects.toBeInstanceOf(
        NotFoundError,
      );
      await expect(
        service.delete(CHAPTER, 'mtg-1', JAKE),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(rows.has('mtg-1')).toBe(true);
    });

    it('refuses the author once the event no longer shows itself to them', async () => {
      rows.set(
        'mtg-exec',
        meeting({ id: 'mtg-exec', event_id: EXEC_EVENT.id, created_by: JAKE }),
      );
      await expect(
        service.delete(CHAPTER, 'mtg-exec', JAKE),
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        service.post(CHAPTER, 'mtg-exec', JAKE, meeting().updated_at),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(rows.has('mtg-exec')).toBe(true);
    });

    it('keeps posted minutes from their author', async () => {
      rows.set(
        'mtg-1',
        meeting({ status: 'posted', posted_at: '2026-11-10T03:00:00.000Z' }),
      );
      await expect(
        service.delete(CHAPTER, 'mtg-1', SECRETARY),
      ).rejects.toBeInstanceOf(NotAllowedError);
      await service.delete(CHAPTER, 'mtg-1', PRESIDENT);
      expect(rows.has('mtg-1')).toBe(false);
    });

    describe('undoing it', () => {
      const posted = () =>
        meeting({ status: 'posted', posted_at: '2026-11-10T03:00:00.000Z' });
      const tooLate = {
        body: expect.objectContaining({ code: 'meeting.delete_settled' }),
      };

      it('brings the minutes back as they were', async () => {
        rows.set('mtg-1', posted());
        await service.delete(CHAPTER, 'mtg-1', PRESIDENT);
        await service.restore(CHAPTER, 'mtg-1', PRESIDENT);
        expect(rows.get('mtg-1')).toEqual(posted());
      });

      it('is only for whoever deleted them', async () => {
        rows.set('mtg-1', meeting());
        await service.delete(CHAPTER, 'mtg-1', PRESIDENT);
        await expect(
          service.restore(CHAPTER, 'mtg-1', SECRETARY),
        ).rejects.toMatchObject(tooLate);
        expect(rows.has('mtg-1')).toBe(false);
      });

      it('is refused once it is too late', async () => {
        rows.set('mtg-1', meeting());
        await service.delete(CHAPTER, 'mtg-1', SECRETARY);
        await expect(
          service.restore(
            CHAPTER,
            'mtg-1',
            SECRETARY,
            new Date(Date.now() + MINUTES_DELETE_UNDO_MS),
          ),
        ).rejects.toMatchObject(tooLate);
      });

      it('says so when the meeting has new minutes', async () => {
        rows.set('mtg-1', meeting());
        await service.delete(CHAPTER, 'mtg-1', SECRETARY);
        rows.set('mtg-2', meeting({ id: 'mtg-2' }));
        await expect(
          service.restore(CHAPTER, 'mtg-1', SECRETARY),
        ).rejects.toMatchObject({
          body: expect.objectContaining({ code: 'meeting.already_started' }),
        });
      });

      // The answer to the first can be lost on a bad connection.
      it('sent twice, says they are back; to someone who can’t read them it says nothing', async () => {
        rows.set('mtg-1', meeting());
        await service.delete(CHAPTER, 'mtg-1', SECRETARY);
        await service.restore(CHAPTER, 'mtg-1', SECRETARY);
        await expect(
          service.restore(CHAPTER, 'mtg-1', SECRETARY),
        ).resolves.toBeUndefined();
        await expect(
          service.restore(CHAPTER, 'mtg-1', JAKE),
        ).rejects.toMatchObject(tooLate);
      });
    });

    // What the database can't reach, an uploaded minutes file (#6313), goes
    // through these listeners.
    describe('once Undo has passed', () => {
      const later = () => new Date(Date.now() + MINUTES_DELETE_UNDO_MS);

      it('tells its deleted listeners, once, and not a moment before', async () => {
        const told: string[] = [];
        service.onMinutesDeleted(async ({ chapterId, meetingId }) => {
          told.push(`${chapterId}:${meetingId}`);
        });
        rows.set('mtg-1', meeting());
        await service.delete(CHAPTER, 'mtg-1', SECRETARY);
        await service.settleDeleted();
        expect(told).toEqual([]);
        await service.settleDeleted(later());
        await service.settleDeleted(later());
        expect(told).toEqual([`${CHAPTER}:mtg-1`]);
      });

      it('tells no listener about minutes that were brought back, or of a delete it refuses', async () => {
        const listener = jest.fn(() => Promise.resolve());
        service.onMinutesDeleted(listener);
        rows.set('mtg-1', meeting());
        await service.delete(CHAPTER, 'mtg-1', SECRETARY);
        await service.restore(CHAPTER, 'mtg-1', SECRETARY);
        await expect(
          service.delete(CHAPTER, 'mtg-1', JAKE),
        ).rejects.toBeInstanceOf(NotFoundError);
        await service.settleDeleted(later());
        expect(listener).not.toHaveBeenCalled();
      });

      it('asks again at the next sweep when a listener fails, and Undo stays over', async () => {
        const listener = jest
          .fn(() => Promise.resolve())
          .mockRejectedValueOnce(new Error('storage down'));
        service.onMinutesDeleted(listener);
        rows.set('mtg-1', meeting());
        await service.delete(CHAPTER, 'mtg-1', SECRETARY);
        await service.settleDeleted(later());
        await expect(
          service.restore(CHAPTER, 'mtg-1', SECRETARY),
        ).rejects.toBeInstanceOf(ConflictError);
        await service.settleDeleted(later());
        await service.settleDeleted(later());
        expect(listener).toHaveBeenCalledTimes(2);
      });
    });
  });

  describe('template', () => {
    it('reads the default sections when the chapter saved none', async () => {
      await expect(service.getTemplate(CHAPTER)).resolves.toEqual([
        'tldr',
        'summary',
        'dates',
        'decisions',
        'action_items',
        'tabled',
        'announcements',
        'discussion_log',
        'attendees',
      ]);
    });

    it('stores known sections in template order', async () => {
      await service.setTemplate(CHAPTER, PRESIDENT, [
        'discussion_log',
        'summary',
        'summary',
      ]);
      // The TL;DR (#5523), Coming up (#5562) and Tabled (#5522) are always
      // on, so a list without them still has them.
      expect(repo.upsertTemplate).toHaveBeenCalledWith(
        CHAPTER,
        ['tldr', 'summary', 'dates', 'tabled', 'discussion_log'],
        PRESIDENT,
      );
    });
  });

  it('never conflicts silently when two officers start the same minutes', async () => {
    repo.create.mockImplementationOnce(async () => {
      rows.set('mtg-race', meeting({ id: 'mtg-race' }));
      return null;
    });
    await expect(
      service.start(CHAPTER, SECRETARY, {
        meeting_type: 'chapter',
        event_id: CHAPTER_EVENT.id,
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });
  describe('minutes with no meeting (Paul, 2026-11-20)', () => {
    it('starts a draft with no event, dated now, that only its author reads', async () => {
      const view = await service.start(CHAPTER, SECRETARY, {
        meeting_type: 'other',
      });
      expect(view.meeting.event_id).toBeNull();
      expect(view.meeting.event_name).toBe('Minutes');
      expect(view.attendees).toBeNull();
      expect(eventService.create).not.toHaveBeenCalled();
      const id = view.meeting.id;
      await expect(service.canRead(CHAPTER, id, SECRETARY)).resolves.toBe(true);
      await expect(service.canRead(CHAPTER, id, VP)).resolves.toBe(false);
      await expect(service.canRead(CHAPTER, id, PRESIDENT)).resolves.toBe(true);
      const { rows: listed } = await service.listWithFacts(CHAPTER, SECRETARY);
      expect(listed.map((row) => row.id)).toEqual([id]);
    });

    it('lets the author edit it and link it to a meeting, but not post it before then', async () => {
      const started = await service.start(CHAPTER, SECRETARY, {
        meeting_type: 'other',
      });
      const id = started.meeting.id;
      const saved = await service.update(CHAPTER, id, SECRETARY, {
        expected_updated_at: started.meeting.updated_at,
        content: { summary: 'Budget passed.' },
      });
      await expect(
        service.post(CHAPTER, id, SECRETARY, saved.meeting.updated_at),
      ).rejects.toMatchObject({
        body: expect.objectContaining({ code: 'meeting.no_event' }),
      });
      expect(notifyMembers).not.toHaveBeenCalled();
      const linked = await service.linkEvent(CHAPTER, id, SECRETARY, {
        event_id: CHAPTER_EVENT.id,
      });
      expect(linked.meeting.event_name).toBe(CHAPTER_EVENT.name);
      // Started as Other with no name, they are filed by the meeting's name.
      expect(linked.meeting.meeting_type).toBe('chapter');
      const posted = await service.post(
        CHAPTER,
        id,
        SECRETARY,
        linked.meeting.updated_at,
      );
      expect(posted.meeting.status).toBe('posted');
    });

    describe('telling the linked listeners (#8302)', () => {
      const LINKED_AT = Date.parse('2026-12-21T23:00:00.000Z');
      let heard: string[];
      let id: string;
      beforeEach(async () => {
        jest.useFakeTimers({ now: LINKED_AT });
        heard = [];
        service.onMinutesLinked(async (row) => {
          heard.push(row.event_id ?? 'none');
        });
        const started = await service.start(CHAPTER, SECRETARY, {
          meeting_type: 'other',
        });
        id = started.meeting.id;
        await service.linkEvent(CHAPTER, id, SECRETARY, {
          event_id: CHAPTER_EVENT.id,
        });
      });
      afterEach(() => jest.useRealTimers());

      it('waits until Undo has passed', async () => {
        jest.setSystemTime(LINKED_AT + MINUTES_LINK_UNDO_MS - 1);
        await service.settleLinks();
        expect(heard).toEqual([]);
        jest.setSystemTime(LINKED_AT + MINUTES_LINK_UNDO_MS);
        await service.settleLinks();
        expect(heard).toEqual([CHAPTER_EVENT.id]);
      });

      it('tells nobody about a link that was undone', async () => {
        await service.unlinkEvent(CHAPTER, id, SECRETARY);
        jest.setSystemTime(LINKED_AT + MINUTES_LINK_UNDO_MS);
        await service.settleLinks();
        expect(heard).toEqual([]);
      });

      it('tells them before the post, which deletes the recording they ask about', async () => {
        let statusThen: string | undefined;
        service.onMinutesLinked(async () => {
          statusThen = rows.get(id)?.status;
        });
        await service.post(CHAPTER, id, SECRETARY, rows.get(id)!.updated_at);
        expect(heard).toEqual([CHAPTER_EVENT.id]);
        expect(statusThen).toBe('draft');
        expect(rows.get(id)).toMatchObject({
          event_linked_at: null,
          event_link_undo: null,
        });
      });
    });

    it('a post refused as stale tells nobody, and the link can still be undone', async () => {
      const heard: string[] = [];
      service.onMinutesLinked(async (row) => {
        heard.push(row.id);
      });
      const started = await service.start(CHAPTER, SECRETARY, {
        meeting_type: 'other',
      });
      const id = started.meeting.id;
      const before = rows.get(id)!.updated_at;
      await service.linkEvent(CHAPTER, id, SECRETARY, {
        event_id: CHAPTER_EVENT.id,
      });
      rows.set(id, {
        ...rows.get(id)!,
        updated_at: new Date(Date.parse(before) + 60_000).toISOString(),
      });
      await expect(
        service.post(CHAPTER, id, SECRETARY, before),
      ).rejects.toMatchObject({
        body: expect.objectContaining({ code: 'meeting.stale' }),
      });
      expect(heard).toEqual([]);
      const undone = await service.unlinkEvent(CHAPTER, id, SECRETARY);
      expect(undone.meeting.event_id).toBeNull();
    });

    it('still refuses an event_id and new_event together', async () => {
      await expect(
        service.start(CHAPTER, SECRETARY, {
          meeting_type: 'chapter',
          event_id: CHAPTER_EVENT.id,
          new_event: {
            name: 'Chapter meeting',
            start_time: '2026-11-11T00:00:00.000Z',
            end_time: '2026-11-11T01:00:00.000Z',
          },
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
    });
  });

  describe('draft states on the list (Paul, 2026-11-20)', () => {
    it('says a draft with nothing in it is not started, and one with words, notes or a recording is', async () => {
      rows.set('mtg-1', meeting({ id: 'mtg-1' }));
      rows.set(
        'mtg-2',
        meeting({ id: 'mtg-2', content: { summary: 'Dues are due.' } }),
      );
      rows.set('mtg-3', meeting({ id: 'mtg-3' }));
      notedDrafts.add('mtg-3');
      const { facts } = await service.listWithFacts(CHAPTER, PRESIDENT);
      expect(facts.get('mtg-1')?.started).toBe(false);
      expect(facts.get('mtg-2')?.started).toBe(true);
      expect(facts.get('mtg-3')?.started).toBe(true);
    });

    it('names who is recording, until their phone says it stopped', async () => {
      rows.set('mtg-1', meeting({ id: 'mtg-1' }));
      await service.markLiveRecording(CHAPTER, 'mtg-1', SECRETARY);
      let { facts } = await service.listWithFacts(CHAPTER, PRESIDENT);
      expect(facts.get('mtg-1')?.recording_by).toBe(SECRETARY);
      await service.clearLiveRecording(CHAPTER, 'mtg-1', SECRETARY);
      ({ facts } = await service.listWithFacts(CHAPTER, PRESIDENT));
      expect(facts.get('mtg-1')?.recording_by).toBeNull();
    });

    it('passes on whether the phone asks to be watched, false when it says nothing (#8045)', async () => {
      rows.set('mtg-1', meeting({ id: 'mtg-1' }));
      await service.markLiveRecording(CHAPTER, 'mtg-1', SECRETARY, true);
      expect(repo.markLiveRecording).toHaveBeenLastCalledWith(
        CHAPTER,
        'mtg-1',
        SECRETARY,
        expect.any(String),
        true,
      );
      await service.markLiveRecording(CHAPTER, 'mtg-1', SECRETARY);
      expect(repo.markLiveRecording).toHaveBeenLastCalledWith(
        CHAPTER,
        'mtg-1',
        SECRETARY,
        expect.any(String),
        false,
      );
    });

    it('reads a phone that stopped beating for three minutes as stopped', async () => {
      jest.useFakeTimers({ now: new Date('2026-11-20T21:00:00.000Z') });
      try {
        rows.set('mtg-1', meeting({ id: 'mtg-1' }));
        await service.markLiveRecording(CHAPTER, 'mtg-1', SECRETARY);
        jest.setSystemTime(new Date('2026-11-20T21:02:59.000Z'));
        let { facts } = await service.listWithFacts(CHAPTER, PRESIDENT);
        expect(facts.get('mtg-1')?.recording_by).toBe(SECRETARY);
        expect(
          await service.liveRecordingsVisibleTo(CHAPTER, JAKE),
        ).toHaveLength(1);
        // The phone died without saying so: no beat for over three minutes.
        jest.setSystemTime(new Date('2026-11-20T21:03:01.000Z'));
        ({ facts } = await service.listWithFacts(CHAPTER, PRESIDENT));
        expect(facts.get('mtg-1')?.recording_by).toBeNull();
        expect(await service.liveRecordingsVisibleTo(CHAPTER, JAKE)).toEqual(
          [],
        );
      } finally {
        jest.useRealTimers();
      }
    });

    it('tells anyone the meeting invites who is recording it, but not someone it leaves out', async () => {
      rows.set('mtg-1', meeting({ id: 'mtg-1' }));
      rows.set(
        'mtg-2',
        meeting({
          id: 'mtg-2',
          event_id: EXEC_EVENT.id,
          created_by: PRESIDENT,
        }),
      );
      await service.markLiveRecording(CHAPTER, 'mtg-1', SECRETARY);
      await service.markLiveRecording(CHAPTER, 'mtg-2', PRESIDENT);
      const forJake = await service.liveRecordingsVisibleTo(CHAPTER, JAKE);
      expect(forJake).toEqual([
        expect.objectContaining({
          meeting_id: 'mtg-1',
          event_id: CHAPTER_EVENT.id,
          user_id: SECRETARY,
        }),
      ]);
    });

    it('lets only someone who may edit the minutes say they are recording them', async () => {
      rows.set('mtg-1', meeting({ id: 'mtg-1' }));
      await expect(
        service.markLiveRecording(CHAPTER, 'mtg-1', VP),
      ).rejects.toBeDefined();
      expect(repo.markLiveRecording).not.toHaveBeenCalled();
    });
  });

  describe('the drafts note-taking reads (#6434)', () => {
    // More newer meetings than the chapter's list reads (500), each posted,
    // and one older draft a member takes notes on.
    const seedOlderDraft = () => {
      for (let i = 0; i < 501; i += 1) {
        const start = new Date(Date.UTC(2026, 10, 20) + i * 60_000);
        const row = meeting({
          id: `mtg-newer-${i}`,
          event_start_time: start.toISOString(),
          status: 'posted',
        });
        rows.set(row.id, row);
      }
      rows.set(
        'mtg-old',
        meeting({
          id: 'mtg-old',
          event_start_time: '2025-01-10T00:00:00.000Z',
        }),
      );
    };

    it('keeps a noted draft listed however many newer meetings the chapter has, without reading its list', async () => {
      seedOlderDraft();
      const drafts = await service.draftsVisibleTo(CHAPTER, JAKE, {
        meetingIds: ['mtg-old', 'mtg-newer-0'],
      });
      // The posted one it also names is no draft.
      expect(drafts.map((row) => row.id)).toEqual(['mtg-old']);
      expect(repo.findByChapter).not.toHaveBeenCalled();
      expect(repo.findDrafts).not.toHaveBeenCalled();
    });

    it("adds the chapter's drafts for an officer who may join any, keeping a named one past them, once each, newest first", async () => {
      // More newer drafts than the officer's chapter read takes (500).
      for (let i = 0; i < 501; i += 1) {
        const start = new Date(Date.UTC(2026, 10, 20) + i * 60_000);
        const row = meeting({
          id: `mtg-newer-draft-${i}`,
          event_start_time: start.toISOString(),
        });
        rows.set(row.id, row);
      }
      seedOlderDraft();
      // Two at one time: the newer minutes first.
      rows.set(
        'mtg-tie-early',
        meeting({
          id: 'mtg-tie-early',
          event_start_time: '2024-01-10T00:00:00.000Z',
          created_at: '2024-01-01T00:00:00.000Z',
        }),
      );
      rows.set(
        'mtg-tie-late',
        meeting({
          id: 'mtg-tie-late',
          event_start_time: '2024-01-10T00:00:00.000Z',
          created_at: '2024-01-02T00:00:00.000Z',
        }),
      );
      const drafts = await service.draftsVisibleTo(CHAPTER, VP, {
        meetingIds: [
          'mtg-tie-early',
          'mtg-old',
          'mtg-tie-late',
          'mtg-newer-draft-500',
        ],
        everyDraft: true,
      });
      const ids = drafts.map((row) => row.id);
      expect(ids).toHaveLength(503);
      expect(ids[0]).toBe('mtg-newer-draft-500');
      expect(ids.slice(-3)).toEqual([
        'mtg-old',
        'mtg-tie-late',
        'mtg-tie-early',
      ]);
      expect(repo.findByChapter).not.toHaveBeenCalled();
    });

    it('leaves out a named draft whose event the member can’t see, and one with no event', async () => {
      rows.set(
        'mtg-exec',
        meeting({ id: 'mtg-exec', event_id: EXEC_EVENT.id }),
      );
      rows.set('mtg-loose', meeting({ id: 'mtg-loose', event_id: null }));
      expect(
        await service.draftsVisibleTo(CHAPTER, JAKE, {
          meetingIds: ['mtg-exec', 'mtg-loose'],
        }),
      ).toEqual([]);
    });

    it('reads nothing for no named drafts', async () => {
      expect(
        await service.draftsVisibleTo(CHAPTER, JAKE, { meetingIds: [] }),
      ).toEqual([]);
      expect(eventService.findVisibleByIds).not.toHaveBeenCalled();
    });
  });

  describe('linking an event (#4935)', () => {
    it('links minutes whose event is gone to an event without minutes', async () => {
      rows.set('mtg-1', meeting({ event_id: null }));
      const view = await service.linkEvent(CHAPTER, 'mtg-1', PRESIDENT, {
        event_id: CHAPTER_EVENT.id,
      });
      expect(view.meeting.event_id).toBe(CHAPTER_EVENT.id);
      expect(repo.update).toHaveBeenCalledWith(
        CHAPTER,
        'mtg-1',
        expect.any(String),
        expect.objectContaining({ event_id: CHAPTER_EVENT.id }),
      );
    });

    it('makes a quiet event after the fact', async () => {
      rows.set('mtg-1', meeting({ event_id: null }));
      await service.linkEvent(CHAPTER, 'mtg-1', PRESIDENT, {
        new_event: {
          name: 'Chapter meeting',
          start_time: '2026-11-11T00:00:00.000Z',
          end_time: '2026-11-11T01:00:00.000Z',
        },
      });
      expect(eventService.create).toHaveBeenCalledWith(
        expect.objectContaining({ silent: true, is_mandatory: false }),
      );
    });

    it('refuses an event that already has minutes', async () => {
      rows.set('mtg-1', meeting({ event_id: null }));
      rows.set('mtg-2', meeting({ id: 'mtg-2', event_id: CHAPTER_EVENT.id }));
      await expect(
        service.linkEvent(CHAPTER, 'mtg-1', PRESIDENT, {
          event_id: CHAPTER_EVENT.id,
        }),
      ).rejects.toMatchObject({
        body: expect.objectContaining({ code: 'meeting.already_started' }),
      });
    });

    it('answers a race on the event with 409, and removes an event it made', async () => {
      rows.set('mtg-1', meeting({ event_id: null }));
      repo.update.mockRejectedValueOnce(
        Object.assign(
          new SupabaseQueryError({ message: 'dup', code: '23505' }),
        ),
      );
      await expect(
        service.linkEvent(CHAPTER, 'mtg-1', PRESIDENT, {
          new_event: {
            name: 'Chapter meeting',
            start_time: '2026-11-11T00:00:00.000Z',
            end_time: '2026-11-11T01:00:00.000Z',
          },
        }),
      ).rejects.toMatchObject({
        body: expect.objectContaining({ code: 'meeting.already_started' }),
      });
      expect(eventService.delete).toHaveBeenCalledWith('evt-new', CHAPTER);
    });

    it('makes no event for meetings:edit alone', async () => {
      PERMISSIONS['user-editor'] = ['meetings:edit'];
      try {
        rows.set('mtg-1', meeting({ event_id: null }));
        await expect(
          service.linkEvent(CHAPTER, 'mtg-1', 'user-editor', {
            new_event: {
              name: 'Chapter meeting',
              start_time: '2026-11-11T00:00:00.000Z',
              end_time: '2026-11-11T01:00:00.000Z',
            },
          }),
        ).rejects.toBeInstanceOf(NotAllowedError);
        expect(eventService.create).not.toHaveBeenCalled();
      } finally {
        delete PERMISSIONS['user-editor'];
      }
    });

    describe('undoing it (#8302)', () => {
      const link = (
        userId: string,
        input: Parameters<MeetingService['linkEvent']>[3],
      ) => service.linkEvent(CHAPTER, 'mtg-1', userId, input);
      const NEW_EVENT = {
        name: 'Budget huddle',
        start_time: '2026-11-11T00:00:00.000Z',
        end_time: '2026-11-11T01:00:00.000Z',
      };
      const loose = () =>
        meeting({
          event_id: null,
          event_name: 'Minutes',
          event_start_time: '2026-11-09T01:12:00.000Z',
          meeting_type: 'other',
        });

      it('puts the minutes back as they were, and leaves a picked meeting alone', async () => {
        rows.set('mtg-1', loose());
        await link(SECRETARY, { event_id: CHAPTER_EVENT.id });
        const view = await service.unlinkEvent(CHAPTER, 'mtg-1', SECRETARY);
        expect(view.meeting).toMatchObject({
          event_id: null,
          event_name: 'Minutes',
          event_start_time: '2026-11-09T01:12:00.000Z',
          meeting_type: 'other',
        });
        expect(view.can_edit).toBe(true);
        expect(eventService.delete).not.toHaveBeenCalled();
      });

      it('takes an event the link made off the calendar', async () => {
        rows.set('mtg-1', loose());
        await link(PRESIDENT, { new_event: NEW_EVENT });
        await service.unlinkEvent(CHAPTER, 'mtg-1', PRESIDENT);
        expect(eventService.delete).toHaveBeenCalledWith('evt-new', CHAPTER);
      });

      it('keeps what was written since', async () => {
        rows.set('mtg-1', loose());
        await link(SECRETARY, { event_id: CHAPTER_EVENT.id });
        rows.set('mtg-1', {
          ...rows.get('mtg-1')!,
          content: { summary: 'Dues are due.' },
        });
        const view = await service.unlinkEvent(CHAPTER, 'mtg-1', SECRETARY);
        expect(view.meeting.content).toEqual({ summary: 'Dues are due.' });
      });

      it('is refused once it is too late, posted, or never linked here', async () => {
        const refused = {
          body: expect.objectContaining({ code: 'meeting.link_settled' }),
        };
        rows.set('mtg-1', meeting());
        await expect(
          service.unlinkEvent(CHAPTER, 'mtg-1', SECRETARY),
        ).rejects.toMatchObject(refused);
        rows.set('mtg-1', loose());
        const linked = await link(SECRETARY, { event_id: CHAPTER_EVENT.id });
        rows.set('mtg-1', {
          ...linked.meeting,
          event_linked_at: new Date(
            Date.now() - MINUTES_LINK_UNDO_MS,
          ).toISOString(),
        });
        await expect(
          service.unlinkEvent(CHAPTER, 'mtg-1', SECRETARY),
        ).rejects.toMatchObject(refused);
        rows.set('mtg-1', linked.meeting);
        await service.post(
          CHAPTER,
          'mtg-1',
          SECRETARY,
          linked.meeting.updated_at,
        );
        await expect(
          service.unlinkEvent(CHAPTER, 'mtg-1', SECRETARY),
        ).rejects.toMatchObject(refused);
      });

      it('keeps the type the writer had picked before linking', async () => {
        rows.set('mtg-1', { ...loose(), meeting_type: 'exec' });
        await link(SECRETARY, { event_id: CHAPTER_EVENT.id });
        rows.set('mtg-1', { ...rows.get('mtg-1')!, meeting_type: 'chapter' });
        const view = await service.unlinkEvent(CHAPTER, 'mtg-1', SECRETARY);
        expect(view.meeting.meeting_type).toBe('chapter');
      });

      it('puts the link back when its event cannot be removed', async () => {
        rows.set('mtg-1', loose());
        await link(PRESIDENT, { new_event: NEW_EVENT });
        eventService.delete.mockRejectedValueOnce(new Error('database'));
        await expect(
          service.unlinkEvent(CHAPTER, 'mtg-1', PRESIDENT),
        ).rejects.toThrow('database');
        expect(rows.get('mtg-1')).toMatchObject({ event_id: 'evt-new' });
        const view = await service.unlinkEvent(CHAPTER, 'mtg-1', PRESIDENT);
        expect(view.meeting.event_id).toBeNull();
      });

      it('is a 404 for the author when an editor made the link', async () => {
        rows.set('mtg-1', loose());
        await link(PRESIDENT, { event_id: CHAPTER_EVENT.id });
        await expect(
          service.unlinkEvent(CHAPTER, 'mtg-1', SECRETARY),
        ).rejects.toBeInstanceOf(NotFoundError);
      });

      it('refuses a new meeting that would hide the minutes from their author', async () => {
        rows.set('mtg-1', loose());
        eventService.findVisibleByIds.mockResolvedValueOnce([]);
        await expect(
          link(SECRETARY, { new_event: NEW_EVENT }),
        ).rejects.toMatchObject({
          body: expect.objectContaining({
            code: 'meeting.link_leaves_you_out',
          }),
        });
        expect(eventService.delete).toHaveBeenCalledWith('evt-new', CHAPTER);
        expect(rows.get('mtg-1')?.event_id).toBeNull();
      });

      it('is a 404 for anyone who could not have linked them', async () => {
        rows.set('mtg-1', loose());
        await link(SECRETARY, { event_id: CHAPTER_EVENT.id });
        await expect(
          service.unlinkEvent(CHAPTER, 'mtg-1', JAKE),
        ).rejects.toBeInstanceOf(NotFoundError);
      });
    });

    it('refuses minutes that already have their event', async () => {
      rows.set('mtg-1', meeting());
      await expect(
        service.linkEvent(CHAPTER, 'mtg-1', PRESIDENT, {
          event_id: CHAPTER_EVENT.id,
        }),
      ).rejects.toBeInstanceOf(ConflictError);
    });
  });
});

describe('keepActionItemDetails', () => {
  const stored = [
    {
      text: 'Send the two reimbursement items to Mark Holloway.',
      details: 'Ben paid cash and has no invoice.',
      owner_user_id: null,
      due_date: null,
    },
  ];

  it('keeps the stored details for a save that leaves the field out, by the item’s words', () => {
    expect(
      keepActionItemDetails(
        [
          {
            text: 'send the two reimbursement items to Mark Holloway',
            owner_user_id: null,
            due_date: '2026-12-07',
          },
          { text: 'Order shirts.', owner_user_id: null, due_date: null },
        ],
        stored,
      ),
    ).toEqual([
      {
        text: 'send the two reimbursement items to Mark Holloway',
        details: 'Ben paid cash and has no invoice.',
        owner_user_id: null,
        due_date: '2026-12-07',
      },
      { text: 'Order shirts.', owner_user_id: null, due_date: null },
    ]);
  });

  it('keeps them through an older build’s rewording, by the item’s place', () => {
    const [reworded] = keepActionItemDetails(
      [
        {
          text: 'Send Ben’s two reimbursement items to Mark Holloway.',
          owner_user_id: null,
          due_date: null,
        },
      ],
      stored,
    );
    expect(reworded.details).toBe('Ben paid cash and has no invoice.');
    // Another list, or the stored item still in it: no guess by place.
    const [added] = keepActionItemDetails(
      [
        { text: 'Order shirts.', owner_user_id: null, due_date: null },
        { ...stored[0], details: undefined },
      ],
      stored,
    );
    expect(added).not.toHaveProperty('details');
  });

  it('takes a save’s own details, and clears them for null or empty', () => {
    const [changed] = keepActionItemDetails(
      [{ ...stored[0], details: 'Also on the stewardship sheet.' }],
      stored,
    );
    expect(changed.details).toBe('Also on the stewardship sheet.');
    for (const details of [null, '']) {
      const [cleared] = keepActionItemDetails(
        [{ ...stored[0], details }],
        stored,
      );
      expect(cleared).not.toHaveProperty('details');
    }
  });
});

describe('keepActionItemTell (#6689)', () => {
  const tell = {
    message: 'The retreat moved to Saturday.',
    to_user_id: '00000000-0000-4000-8000-000000000001',
    to_channel_id: null,
  };
  const stored = [
    {
      text: 'Tell Sam Rivera the retreat moved to Saturday.',
      owner_user_id: null,
      due_date: null,
      tell,
    },
  ];

  it('keeps the stored message for a save that leaves it out, by the item’s words', () => {
    const [kept, other] = keepActionItemTell(
      [
        {
          text: 'tell Sam Rivera the retreat moved to Saturday',
          owner_user_id: null,
          due_date: null,
        },
        { text: 'Order shirts.', owner_user_id: null, due_date: null },
      ],
      stored,
    );
    expect(kept.tell).toEqual(tell);
    expect(other).not.toHaveProperty('tell');
  });

  it('never carries it to reworded news, and takes a save’s own message or null', () => {
    const [reworded] = keepActionItemTell(
      [
        {
          text: 'Tell Sam Rivera the retreat moved to Sunday.',
          owner_user_id: null,
          due_date: null,
        },
      ],
      stored,
    );
    expect(reworded).not.toHaveProperty('tell');
    const [cleared] = keepActionItemTell(
      [{ ...stored[0], tell: null }],
      stored,
    );
    expect(cleared.tell).toBeNull();
    const own = { ...tell, message: 'Retreat is Saturday now.' };
    const [changed] = keepActionItemTell([{ ...stored[0], tell: own }], stored);
    expect(changed.tell).toEqual(own);
  });
});
