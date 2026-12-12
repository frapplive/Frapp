import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import {
  ActivityStandingService,
  acceptableWeekStart,
  defaultWeekStart,
} from './activity-standing.service';
import type { Event } from '#domain/entities/event.entity';
import type { EventAttendance } from '#domain/entities/event-attendance.entity';
import type { ServiceEntry } from '#domain/entities/service-entry.entity';
import type { StudySession } from '#domain/entities/study.entity';

const CHAPTER = 'chapter-1';
const ME = 'user-me';
const OTHER = 'user-other';
const BROTHER_ROLE = 'role-brother';
const PLEDGE_ROLE = 'role-pledge';
const ALUMNI_ROLE = 'role-alumni';

// A Thursday evening.
const NOW = new Date('2026-11-12T20:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const at = (offsetMs: number) =>
  new Date(NOW.getTime() + offsetMs).toISOString();
// The latest archive ended 1 Sep, so the semester is everything after it.
const SEMESTER_SINCE = new Date('2026-09-01T23:59:59.999Z');
// The events read reaches as far ahead as check-in can open (two hours).
const READ_UNTIL = at(2 * HOUR);

const event = (overrides: Partial<Event>): Event =>
  ({
    id: 'event-1',
    chapter_id: CHAPTER,
    name: 'Chapter meeting',
    location: null,
    start_time: at(-7 * DAY),
    end_time: at(-7 * DAY + HOUR),
    point_value: 10,
    is_mandatory: true,
    required_role_ids: null,
    optional_role_ids: null,
    excluded_role_ids: null,
    others_invited: null,
    check_in_opens_minutes: 10,
    parent_event_id: null,
    created_by: null,
    created_at: at(-30 * DAY),
    ...overrides,
  }) as Event;

const attendance = (
  eventId: string,
  status: EventAttendance['status'],
): EventAttendance => ({
  id: `att-${eventId}`,
  event_id: eventId,
  user_id: ME,
  status,
  check_in_time: null,
  excuse_reason: null,
  marked_by: null,
  checked_in_by: null,
  created_at: at(-DAY),
});

const entry = (overrides: Partial<ServiceEntry>): ServiceEntry =>
  ({
    id: 'entry-1',
    chapter_id: CHAPTER,
    user_id: ME,
    date: '2026-10-01',
    duration_minutes: 60,
    description: 'Food bank',
    status: 'APPROVED',
    ...overrides,
  }) as ServiceEntry;

const session = (overrides: Partial<StudySession>): StudySession =>
  ({
    id: 'session-1',
    chapter_id: CHAPTER,
    user_id: ME,
    geofence_id: 'zone-1',
    status: 'COMPLETED',
    start_time: at(-DAY),
    end_time: at(-DAY + HOUR),
    total_foreground_minutes: 60,
    ...overrides,
  }) as StudySession;

function build(
  options: {
    roleIds?: string[];
    joinedAt?: string;
    board?: { user_id: string; total: number }[];
    events?: Event[];
    rows?: EventAttendance[];
    /** Event ids the member's excuse is still pending on. */
    pendingExcuses?: string[];
    entries?: ServiceEntry[];
    sessions?: StudySession[];
    since?: Date | null;
    goals?: {
      points: number | null;
      service: number | null;
      study: number | null;
    };
  } = {},
) {
  const pointsService = {
    getActiveSemesterSince: jest
      .fn()
      .mockResolvedValue(
        options.since === undefined ? SEMESTER_SINCE : options.since,
      ),
    getLeaderboard: jest.fn().mockResolvedValue(options.board ?? []),
  };
  const serviceEntryService = {
    findByChapterFiltered: jest.fn().mockResolvedValue(options.entries ?? []),
  };
  const studyService = {
    listSessionsStartedSince: jest
      .fn()
      .mockResolvedValue(options.sessions ?? []),
  };
  const eventService = {
    findByChapter: jest.fn().mockResolvedValue(options.events ?? []),
  };
  const rbacService = {
    getAlumniRoleId: jest.fn().mockResolvedValue(ALUMNI_ROLE),
  };
  const goalService = {
    goalsForMember: jest
      .fn()
      .mockResolvedValue(
        options.goals ?? { points: null, service: null, study: null },
      ),
  };
  const memberRepo = {
    findByUserAndChapter: jest.fn().mockResolvedValue({
      user_id: ME,
      chapter_id: CHAPTER,
      role_ids: options.roleIds ?? [BROTHER_ROLE],
      created_at: options.joinedAt ?? '2026-01-01T00:00:00.000Z',
    }),
  };
  const attendanceRepo = {
    findByUserForEvents: jest.fn().mockResolvedValue(options.rows ?? []),
  };
  const excuseRepo = {
    // Only the ids it was asked about, as the query's `.in()` narrows them.
    findPendingEventIdsByUser: jest.fn(
      async (_chapterId: string, _userId: string, ids: readonly string[]) =>
        (options.pendingExcuses ?? []).filter((id) => ids.includes(id)),
    ),
  };
  const service = new ActivityStandingService(
    pointsService as never,
    serviceEntryService as never,
    studyService as never,
    eventService as never,
    rbacService as never,
    goalService as never,
    memberRepo as never,
    attendanceRepo as never,
    excuseRepo as never,
  );
  return {
    service,
    pointsService,
    serviceEntryService,
    studyService,
    eventService,
    rbacService,
    attendanceRepo,
    excuseRepo,
    goalService,
    memberRepo,
  };
}

const read = (
  service: ActivityStandingService,
  modules: Record<string, boolean> | null = null,
  weekStart?: Date,
) => service.getStanding(CHAPTER, ME, modules, { now: NOW, weekStart });

describe('ActivityStandingService', () => {
  let reportSpy: jest.SpyInstance;
  beforeEach(() => {
    reportSpy = jest
      .spyOn(caughtFailure, 'reportCaughtFailure')
      .mockImplementation(() => undefined);
  });
  afterEach(() => reportSpy.mockRestore());

  describe('points', () => {
    it('serves the semester total and the place on the semester board', async () => {
      const { service, pointsService } = build({
        board: [
          { user_id: OTHER, total: 60 },
          { user_id: ME, total: 42 },
          { user_id: 'user-3', total: 10 },
        ],
      });
      const standing = await read(service);
      expect(standing.points).toEqual({
        total: 42,
        rank: 2,
        tied: 1,
        ranked: 3,
        goal: null,
      });
      expect(pointsService.getLeaderboard).toHaveBeenCalledWith(
        CHAPTER,
        'semester',
      );
    });

    it('shares a place on equal totals, as the leaderboard does', async () => {
      const { service } = build({
        board: [
          { user_id: OTHER, total: 0 },
          { user_id: 'user-3', total: 0 },
          { user_id: ME, total: 0 },
        ],
      });
      expect((await read(service)).points).toMatchObject({ rank: 1, tied: 3 });
    });

    it('counts who shares the place, and only them', async () => {
      const { service } = build({
        board: [
          { user_id: OTHER, total: 60 },
          { user_id: 'user-3', total: 42 },
          { user_id: ME, total: 42 },
          { user_id: 'user-4', total: 10 },
        ],
      });
      expect((await read(service)).points).toMatchObject({
        rank: 2,
        tied: 2,
        ranked: 4,
      });
    });

    it('has no place when the member is not on the board', async () => {
      const { service } = build({ board: [{ user_id: OTHER, total: 5 }] });
      expect((await read(service)).points).toEqual({
        total: 0,
        rank: null,
        tied: 0,
        ranked: 1,
        goal: null,
      });
    });
  });

  describe('required events', () => {
    it('counts past required events and the ones attended, leaving excused out', async () => {
      const { service, attendanceRepo } = build({
        events: [
          event({ id: 'present' }),
          event({ id: 'late' }),
          event({ id: 'absent' }),
          event({ id: 'no-row' }),
          event({ id: 'excused' }),
        ],
        rows: [
          attendance('present', 'PRESENT'),
          attendance('late', 'LATE'),
          attendance('absent', 'ABSENT'),
          attendance('excused', 'EXCUSED'),
        ],
      });
      expect((await read(service)).required_events).toEqual({
        required: 4,
        attended: 2,
        excused: 1,
      });
      expect(attendanceRepo.findByUserForEvents).toHaveBeenCalledWith(ME, [
        'present',
        'late',
        'absent',
        'no-row',
        'excused',
      ]);
    });

    it('leaves out optional events and ones a role excuses the member from', async () => {
      const { service } = build({
        roleIds: [BROTHER_ROLE],
        events: [
          event({ id: 'optional', is_mandatory: false }),
          event({
            id: 'pledges-only',
            required_role_ids: [PLEDGE_ROLE],
            optional_role_ids: [BROTHER_ROLE],
            others_invited: false,
          }),
          event({ id: 'required' }),
        ],
      });
      expect((await read(service)).required_events).toEqual({
        required: 1,
        attended: 0,
        excused: 0,
      });
    });

    it('holds an alumnus only to events that name an alumni role', async () => {
      const { service } = build({
        roleIds: [ALUMNI_ROLE],
        events: [event({ id: 'default-required' })],
      });
      expect((await read(service)).required_events?.required).toBe(0);
    });

    it('does not count an event whose check-in is still open, unless the member checked in', async () => {
      const tonight = {
        start_time: at(-HOUR),
        end_time: at(HOUR),
      };
      const { service } = build({
        events: [
          event({ id: 'open-not-in', ...tonight }),
          event({ id: 'open-checked-in', ...tonight }),
        ],
        rows: [attendance('open-checked-in', 'PRESENT')],
      });
      expect((await read(service)).required_events).toEqual({
        required: 1,
        attended: 1,
        excused: 0,
      });
    });

    it('counts a check-in or an excusal made before the event starts', async () => {
      // Check-in opens up to two hours early; the read reaches that far ahead.
      const soon = {
        start_time: at(HOUR),
        end_time: at(2 * HOUR),
        check_in_opens_minutes: 120,
      };
      const { service } = build({
        events: [
          event({ id: 'early-in', ...soon }),
          event({ id: 'excused-ahead', ...soon }),
          event({ id: 'not-yet', ...soon }),
        ],
        rows: [
          attendance('early-in', 'PRESENT'),
          attendance('excused-ahead', 'EXCUSED'),
        ],
      });
      expect((await read(service)).required_events).toEqual({
        required: 1,
        attended: 1,
        excused: 1,
      });
    });

    it('does not count an event the member has a pending excuse for, even one the sweep already marked', async () => {
      const { service, excuseRepo } = build({
        events: [
          event({ id: 'pending-no-row' }),
          event({ id: 'pending-after-sweep' }),
          event({ id: 'missed' }),
          event({ id: 'present' }),
        ],
        rows: [
          attendance('pending-after-sweep', 'ABSENT'),
          attendance('present', 'PRESENT'),
        ],
        pendingExcuses: ['pending-no-row', 'pending-after-sweep'],
      });
      expect((await read(service)).required_events).toEqual({
        required: 2,
        attended: 1,
        excused: 0,
      });
      // Asked only about the events nothing has settled.
      expect(excuseRepo.findPendingEventIdsByUser).toHaveBeenCalledWith(
        CHAPTER,
        ME,
        ['pending-no-row', 'pending-after-sweep', 'missed'],
      );
    });

    it('reads no excuses when every required event is settled', async () => {
      const { service, excuseRepo } = build({
        events: [event({ id: 'present' }), event({ id: 'excused' })],
        rows: [
          attendance('present', 'PRESENT'),
          attendance('excused', 'EXCUSED'),
        ],
      });
      await read(service);
      expect(excuseRepo.findPendingEventIdsByUser).not.toHaveBeenCalled();
    });

    it('reads from the semester start when the member joined before it', async () => {
      const { service, eventService } = build({
        joinedAt: '2026-01-15T00:00:00.000Z',
        events: [
          // Last spring's meeting: after they joined, before this semester.
          event({
            id: 'last-semester',
            start_time: '2026-04-01T18:00:00.000Z',
          }),
          event({ id: 'this-semester' }),
        ],
      });
      expect((await read(service)).required_events?.required).toBe(1);
      expect(eventService.findByChapter).toHaveBeenCalledWith(CHAPTER, ME, {
        endsAfter: SEMESTER_SINCE.toISOString(),
        startsBefore: READ_UNTIL,
      });
    });

    it('reads from the semester start, and leaves out events before the member joined', async () => {
      const joinedAt = at(-10 * DAY);
      const { service, eventService } = build({
        joinedAt,
        events: [
          event({ id: 'before-joining', start_time: at(-20 * DAY) }),
          event({ id: 'after-joining' }),
        ],
      });
      expect((await read(service)).required_events?.required).toBe(1);
      expect(eventService.findByChapter).toHaveBeenCalledWith(CHAPTER, ME, {
        endsAfter: joinedAt,
        startsBefore: READ_UNTIL,
      });
    });

    it('reads every event so far when the chapter has never rolled over', async () => {
      const { service, eventService } = build({
        since: null,
        joinedAt: 'not a date',
      });
      await read(service);
      expect(eventService.findByChapter).toHaveBeenCalledWith(CHAPTER, ME, {
        endsAfter: new Date(0).toISOString(),
        startsBefore: READ_UNTIL,
      });
    });
  });

  describe('the required events list', () => {
    const list = (
      service: ActivityStandingService,
      modules: Record<string, boolean> | null = null,
    ) => service.listRequiredEvents(CHAPTER, ME, modules, NOW);

    it("lists each required event with the caller's mark, oldest first as read", async () => {
      const { service } = build({
        events: [
          event({ id: 'present' }),
          event({ id: 'late' }),
          event({ id: 'absent' }),
          event({ id: 'no-row' }),
          event({ id: 'excused' }),
          event({ id: 'optional', is_mandatory: false }),
        ],
        rows: [
          attendance('present', 'PRESENT'),
          attendance('late', 'LATE'),
          { ...attendance('absent', 'ABSENT'), marked_by: OTHER },
          { ...attendance('excused', 'EXCUSED'), marked_by: OTHER },
        ],
      });
      const rows = await list(service);
      expect(
        rows.map((row) => [row.event.id, row.status, row.marked_by]),
      ).toEqual([
        ['present', 'PRESENT', null],
        ['late', 'LATE', null],
        ['absent', 'ABSENT', OTHER],
        // Closed with no row: a miss nobody has written down yet.
        ['no-row', 'ABSENT', null],
        ['excused', 'EXCUSED', OTHER],
      ]);
    });

    it('agrees with the count on the same events', async () => {
      const options = {
        events: [
          event({ id: 'present' }),
          event({ id: 'absent' }),
          event({ id: 'excused' }),
          event({ id: 'open', start_time: at(-HOUR), end_time: at(HOUR) }),
        ],
        rows: [
          attendance('present', 'PRESENT'),
          attendance('excused', 'EXCUSED'),
        ],
      };
      const rows = await list(build(options).service);
      const counted = rows.filter(
        (row) => row.status !== null && row.status !== 'EXCUSED',
      );
      expect((await read(build(options).service)).required_events).toEqual({
        required: counted.length,
        attended: counted.filter((row) => row.status === 'PRESENT').length,
        excused: rows.filter((row) => row.status === 'EXCUSED').length,
      });
    });

    it('reaches every required event still to come, with no mark on them', async () => {
      const { service, eventService } = build({
        events: [
          event({ id: 'past' }),
          event({ id: 'tonight', start_time: at(-HOUR), end_time: at(HOUR) }),
          event({
            id: 'next-month',
            start_time: at(30 * DAY),
            end_time: at(30 * DAY + HOUR),
          }),
        ],
      });
      const rows = await list(service);
      expect(rows.map((row) => [row.event.id, row.status])).toEqual([
        ['past', 'ABSENT'],
        ['tonight', null],
        ['next-month', null],
      ]);
      // From the semester's start, with no end: the count stops two hours out.
      expect(eventService.findByChapter).toHaveBeenCalledWith(CHAPTER, ME, {
        endsAfter: SEMESTER_SINCE.toISOString(),
        startsBefore: '9999-12-31T23:59:59.999Z',
      });
    });

    it('keeps a check-in or an excusal made before the event starts', async () => {
      const soon = { start_time: at(HOUR), end_time: at(2 * HOUR) };
      const { service } = build({
        events: [
          event({ id: 'early-in', ...soon }),
          event({ id: 'excused-ahead', ...soon }),
        ],
        rows: [
          attendance('early-in', 'PRESENT'),
          attendance('excused-ahead', 'EXCUSED'),
        ],
      });
      expect((await list(service)).map((row) => row.status)).toEqual([
        'PRESENT',
        'EXCUSED',
      ]);
    });

    it('does not hold an absent mark against them while check-in is open', async () => {
      const { service } = build({
        events: [
          event({ id: 'open', start_time: at(-HOUR), end_time: at(HOUR) }),
        ],
        rows: [{ ...attendance('open', 'ABSENT'), marked_by: OTHER }],
      });
      expect(await list(service)).toEqual([
        expect.objectContaining({ status: null, marked_by: null }),
      ]);
    });

    it('says an excuse is waiting, and calls it no miss, until someone decides', async () => {
      const { service } = build({
        events: [
          event({ id: 'pending-closed' }),
          event({ id: 'pending-after-sweep' }),
          event({
            id: 'pending-ahead',
            start_time: at(3 * DAY),
            end_time: at(3 * DAY + HOUR),
          }),
          event({ id: 'missed' }),
        ],
        rows: [attendance('pending-after-sweep', 'ABSENT')],
        pendingExcuses: [
          'pending-closed',
          'pending-after-sweep',
          'pending-ahead',
        ],
      });
      expect(
        (await list(service)).map((row) => [
          row.event.id,
          row.status,
          row.excuse_pending,
        ]),
      ).toEqual([
        ['pending-closed', null, true],
        ['pending-after-sweep', null, true],
        ['pending-ahead', null, true],
        ['missed', 'ABSENT', false],
      ]);
    });

    it('leaves out what does not hold the caller: before they joined, another role, an alumnus by default', async () => {
      const joined = build({
        joinedAt: at(-3 * DAY),
        events: [event({ id: 'before-joining' })],
      });
      expect(await list(joined.service)).toEqual([]);

      const otherRole = build({
        events: [
          event({
            id: 'pledges-only',
            is_mandatory: false,
            required_role_ids: [PLEDGE_ROLE],
          }),
        ],
      });
      expect(await list(otherRole.service)).toEqual([]);

      const alumnus = build({
        roleIds: [ALUMNI_ROLE],
        events: [event({ id: 'default-required' })],
      });
      expect(await list(alumnus.service)).toEqual([]);
    });

    it('is empty, and reads nothing, when the chapter has Events off', async () => {
      const { service, eventService, memberRepo } = build({
        events: [event({ id: 'present' })],
      });
      expect(await list(service, { events: false })).toEqual([]);
      expect(eventService.findByChapter).not.toHaveBeenCalled();
      expect(memberRepo.findByUserAndChapter).not.toHaveBeenCalled();
    });

    it('fails when a read fails, where the count would be served null', async () => {
      const { service, eventService } = build();
      eventService.findByChapter.mockRejectedValue(new Error('down'));
      await expect(list(service)).rejects.toThrow('down');
    });
  });

  describe('service hours', () => {
    it('sums approved and pending minutes from the day after the archive', async () => {
      const { service, serviceEntryService } = build({
        entries: [
          entry({ id: 'a', duration_minutes: 90 }),
          entry({ id: 'b', duration_minutes: 30 }),
          entry({ id: 'p', status: 'PENDING', duration_minutes: 45 }),
          entry({ id: 'r', status: 'REJECTED', duration_minutes: 600 }),
          // Never someone else's, whatever the read returns.
          entry({ id: 'x', user_id: OTHER, duration_minutes: 600 }),
        ],
      });
      expect((await read(service)).service).toEqual({
        approved_minutes: 120,
        pending_minutes: 45,
        goal_minutes: null,
      });
      expect(serviceEntryService.findByChapterFiltered).toHaveBeenCalledWith(
        CHAPTER,
        { userId: ME, startDate: '2026-09-02' },
      );
    });
  });

  describe('study', () => {
    it("sums ended sessions that started in the client's week", async () => {
      const weekStart = new Date('2026-11-08T05:00:00.000Z');
      const { service, studyService } = build({
        sessions: [
          session({ id: 'in-week', total_foreground_minutes: 50 }),
          session({
            id: 'expired',
            status: 'EXPIRED',
            total_foreground_minutes: 20,
          }),
          session({
            id: 'running',
            status: 'ACTIVE',
            total_foreground_minutes: 30,
          }),
        ],
      });
      expect((await read(service, null, weekStart)).study).toEqual({
        minutes: 70,
        week_start: weekStart.toISOString(),
        goal_minutes: null,
      });
      // The week bound is the query's, and the read is the one that settles
      // nothing (so a hot read never writes).
      expect(studyService.listSessionsStartedSince).toHaveBeenCalledWith(
        ME,
        CHAPTER,
        weekStart,
      );
    });

    it('defaults the week to last Sunday at midnight UTC', () => {
      expect(defaultWeekStart(NOW).toISOString()).toBe(
        '2026-11-08T00:00:00.000Z',
      );
    });

    it('accepts a week start within the last eight days only', () => {
      expect(acceptableWeekStart(new Date(at(-3 * DAY)), NOW)).toBe(true);
      expect(acceptableWeekStart(new Date(at(10 * HOUR)), NOW)).toBe(true);
      expect(acceptableWeekStart(new Date(at(-9 * DAY)), NOW)).toBe(false);
      expect(acceptableWeekStart(new Date(at(2 * DAY)), NOW)).toBe(false);
    });
  });

  describe('goals', () => {
    it("carries the member's goal on points, service and study", async () => {
      const { service, goalService } = build({
        roleIds: [PLEDGE_ROLE],
        board: [{ user_id: ME, total: 12 }],
        goals: { points: 40, service: 600, study: 360 },
      });
      const standing = await read(service);
      expect(standing.points?.goal).toBe(40);
      expect(standing.service?.goal_minutes).toBe(600);
      expect(standing.study?.goal_minutes).toBe(360);
      expect(goalService.goalsForMember).toHaveBeenCalledWith(CHAPTER, [
        PLEDGE_ROLE,
      ]);
    });

    it('keeps the numbers, with no goal, when goals cannot be read', async () => {
      const { service, goalService } = build({
        board: [{ user_id: ME, total: 12 }],
      });
      goalService.goalsForMember.mockRejectedValue(new Error('db'));
      const standing = await read(service);
      expect(standing.points).toMatchObject({ total: 12, goal: null });
      expect(standing.study?.goal_minutes).toBeNull();
      expect(standing.unavailable).toEqual([]);
      expect(reportSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ site: 'activity-standing:goals' }),
      );
    });

    it('reads neither goals nor the member row when only events-free parts are off', async () => {
      const { service, goalService, memberRepo } = build();
      await read(service, { points: false, events: false, hours: false });
      expect(goalService.goalsForMember).not.toHaveBeenCalled();
      expect(memberRepo.findByUserAndChapter).not.toHaveBeenCalled();
    });

    it('reads no goals when points and hours are off', async () => {
      const { service, goalService } = build();
      await read(service, { points: false, hours: false });
      expect(goalService.goalsForMember).not.toHaveBeenCalled();
    });

    it('reports a failed member read once, as the member read, not as goals', async () => {
      const { service, memberRepo } = build({
        board: [{ user_id: ME, total: 12 }],
      });
      memberRepo.findByUserAndChapter.mockRejectedValue(new Error('timeout'));
      const standing = await read(service);
      expect(standing.points).toMatchObject({ total: 12, goal: null });
      const sites = reportSpy.mock.calls.map(
        ([, report]) => (report as { site: string }).site,
      );
      expect(sites).not.toContain('activity-standing:goals');
      expect(sites).toContain('activity-standing:required-events');
    });

    it('names a failed member read itself when events is off', async () => {
      const { service, memberRepo } = build();
      memberRepo.findByUserAndChapter.mockRejectedValue(new Error('timeout'));
      await read(service, { events: false });
      expect(reportSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ site: 'activity-standing:member' }),
      );
    });
  });

  describe('modules and failures', () => {
    it('serves null for a module the chapter has off, and reads nothing for it', async () => {
      const { service, pointsService, eventService, studyService } = build();
      const standing = await read(service, {
        points: false,
        events: false,
        hours: false,
      });
      expect(standing).toMatchObject({
        points: null,
        required_events: null,
        service: null,
        study: null,
        unavailable: [],
      });
      expect(pointsService.getLeaderboard).not.toHaveBeenCalled();
      expect(eventService.findByChapter).not.toHaveBeenCalled();
      expect(studyService.listSessionsStartedSince).not.toHaveBeenCalled();
    });

    it('names a part that fails and serves the others', async () => {
      const { service, studyService } = build({
        board: [{ user_id: ME, total: 5 }],
      });
      studyService.listSessionsStartedSince.mockRejectedValue(
        new Error('boom'),
      );
      const standing = await read(service);
      expect(standing.study).toBeNull();
      expect(standing.unavailable).toEqual(['study']);
      expect(standing.points?.total).toBe(5);
      expect(reportSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ site: 'activity-standing:study' }),
      );
    });

    it('fails the semester parts, rather than counting all-time, when the semester read fails', async () => {
      const { service, pointsService } = build();
      pointsService.getActiveSemesterSince.mockRejectedValue(new Error('db'));
      const standing = await read(service);
      expect(standing.required_events).toBeNull();
      expect(standing.service).toBeNull();
      expect(standing.unavailable).toEqual(['required_events', 'service']);
      expect(standing.study).not.toBeNull();
    });
  });

  describe('getStudyStanding', () => {
    it('matches getStanding().study and never calls points, events, or service dependencies', async () => {
      const weekStart = new Date('2026-11-08T05:00:00.000Z');
      const options = {
        roleIds: [PLEDGE_ROLE],
        sessions: [
          session({ id: 'in-week', total_foreground_minutes: 50 }),
          session({
            id: 'expired',
            status: 'EXPIRED',
            total_foreground_minutes: 25,
          }),
          session({
            id: 'running',
            status: 'ACTIVE',
            total_foreground_minutes: 30,
          }),
        ],
        goals: { points: 40, service: 600, study: 360 },
      };

      const full = await read(build(options).service, null, weekStart);
      const ctx = build(options);
      const study = await ctx.service.getStudyStanding(CHAPTER, ME, null, {
        now: NOW,
        weekStart,
      });

      expect(study).toEqual(full.study);
      expect(study).toEqual({
        minutes: 75,
        week_start: weekStart.toISOString(),
        goal_minutes: 360,
      });
      expect(ctx.studyService.listSessionsStartedSince).toHaveBeenCalledWith(
        ME,
        CHAPTER,
        weekStart,
      );
      expect(ctx.memberRepo.findByUserAndChapter).toHaveBeenCalledWith(
        ME,
        CHAPTER,
      );
      expect(ctx.goalService.goalsForMember).toHaveBeenCalledWith(CHAPTER, [
        PLEDGE_ROLE,
      ]);
      expect(ctx.pointsService.getActiveSemesterSince).not.toHaveBeenCalled();
      expect(ctx.pointsService.getLeaderboard).not.toHaveBeenCalled();
      expect(ctx.eventService.findByChapter).not.toHaveBeenCalled();
      expect(ctx.attendanceRepo.findByUserForEvents).not.toHaveBeenCalled();
      expect(ctx.excuseRepo.findPendingEventIdsByUser).not.toHaveBeenCalled();
      expect(ctx.rbacService.getAlumniRoleId).not.toHaveBeenCalled();
      expect(
        ctx.serviceEntryService.findByChapterFiltered,
      ).not.toHaveBeenCalled();
    });

    it('returns null and reads nothing when the hours module is off', async () => {
      const ctx = build({
        sessions: [session({ total_foreground_minutes: 45 })],
        goals: { points: null, service: null, study: 300 },
      });
      const study = await ctx.service.getStudyStanding(
        CHAPTER,
        ME,
        { hours: false },
        { now: NOW },
      );

      expect(study).toBeNull();
      expect(ctx.studyService.listSessionsStartedSince).not.toHaveBeenCalled();
      expect(ctx.memberRepo.findByUserAndChapter).not.toHaveBeenCalled();
      expect(ctx.goalService.goalsForMember).not.toHaveBeenCalled();
      expect(ctx.pointsService.getActiveSemesterSince).not.toHaveBeenCalled();
      expect(ctx.pointsService.getLeaderboard).not.toHaveBeenCalled();
      expect(ctx.eventService.findByChapter).not.toHaveBeenCalled();
      expect(
        ctx.serviceEntryService.findByChapterFiltered,
      ).not.toHaveBeenCalled();
    });

    it('degrades gracefully to goal_minutes: null when goals cannot be read', async () => {
      const ctx = build({
        sessions: [session({ total_foreground_minutes: 90 })],
      });
      ctx.goalService.goalsForMember.mockRejectedValue(new Error('db'));

      const study = await ctx.service.getStudyStanding(CHAPTER, ME, null, {
        now: NOW,
      });

      expect(study).toEqual({
        minutes: 90,
        week_start: defaultWeekStart(NOW).toISOString(),
        goal_minutes: null,
      });
      expect(reportSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ site: 'activity-standing:goals' }),
      );
    });

    it('degrades gracefully to goal_minutes: null when the member row cannot be read', async () => {
      const ctx = build({
        sessions: [session({ total_foreground_minutes: 40 })],
      });
      ctx.memberRepo.findByUserAndChapter.mockRejectedValue(
        new Error('timeout'),
      );

      const study = await ctx.service.getStudyStanding(CHAPTER, ME, null, {
        now: NOW,
      });

      expect(study).toEqual({
        minutes: 40,
        week_start: defaultWeekStart(NOW).toISOString(),
        goal_minutes: null,
      });
      expect(reportSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ site: 'activity-standing:member' }),
      );
    });

    it('returns null and reports activity-standing:study at error level when the study read fails', async () => {
      const ctx = build({
        goals: { points: null, service: null, study: 600 },
      });
      ctx.studyService.listSessionsStartedSince.mockRejectedValue(
        new Error('study db down'),
      );

      const study = await ctx.service.getStudyStanding(CHAPTER, ME, null, {
        now: NOW,
      });

      expect(study).toBeNull();
      expect(reportSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          level: 'error',
          site: 'activity-standing:study',
        }),
      );
    });
  });
});
