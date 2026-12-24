import type { RoleArea } from '@repo/validation';
import { RoleInclusions } from '#domain/utils/role-inclusions';
import { inclusionCases } from '#test/helpers/inclusion-cases.fixture';
import { SystemPermissions } from '#domain/constants/permissions';
import type { StudySession } from '#domain/entities/study.entity';
import {
  ConflictError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';
import type { IStudySessionRepository } from '#domain/repositories/study.repository.interface';
import { StudyTimerService } from './study-timer.service';

const CHAPTER = 'chapter-1';
const MEMBER = 'user-member';
const HOLDER = 'user-holder';
const OTHER = 'user-other';

const STARTED = '2026-12-22T18:00:00.000Z';
const after = (minutes: number, seconds = 0) =>
  new Date(Date.parse(STARTED) + (minutes * 60 + seconds) * 1000);

const sessionRow = (overrides: Partial<StudySession> = {}): StudySession => ({
  id: 'session-1',
  chapter_id: CHAPTER,
  user_id: MEMBER,
  geofence_id: null,
  status: 'ACTIVE',
  start_time: STARTED,
  end_time: null,
  last_heartbeat_at: STARTED,
  paused_at: null,
  total_foreground_minutes: 0,
  points_awarded: false,
  location_reject_streak: 0,
  removed_at: null,
  removed_by: null,
  created_at: STARTED,
  ...overrides,
});

/**
 * The table as the timer sees it: one active session a member and chapter
 * (the unique index), a finish that changes only a session still active, and
 * a session taken off that nothing returns.
 */
class SessionTable implements IStudySessionRepository {
  rows: StudySession[] = [];

  private kept = () => this.rows.filter((row) => !row.removed_at);

  findActiveByUserAndChapter(userId: string, chapterId: string) {
    return Promise.resolve(
      this.kept().find(
        (row) =>
          row.user_id === userId &&
          row.chapter_id === chapterId &&
          row.status === 'ACTIVE',
      ) ?? null,
    );
  }

  findById(id: string, chapterId: string) {
    return Promise.resolve(
      this.kept().find(
        (row) => row.id === id && row.chapter_id === chapterId,
      ) ?? null,
    );
  }

  findByUserAndChapter(userId: string, chapterId: string) {
    return Promise.resolve(
      this.kept().filter(
        (row) => row.user_id === userId && row.chapter_id === chapterId,
      ),
    );
  }

  create(data: Partial<StudySession>) {
    if (
      this.rows.some(
        (row) =>
          row.user_id === data.user_id &&
          row.chapter_id === data.chapter_id &&
          row.status === 'ACTIVE',
      )
    ) {
      return Promise.reject(
        Object.assign(new Error('duplicate key'), { code: '23505' }),
      );
    }
    const row = sessionRow({ id: `session-${this.rows.length + 1}`, ...data });
    this.rows.push(row);
    return Promise.resolve(row);
  }

  finish(
    id: string,
    chapterId: string,
    finish: { end_time: string; minutes: number },
  ) {
    const row = this.rows.find(
      (r) => r.id === id && r.chapter_id === chapterId && r.status === 'ACTIVE',
    );
    if (!row) return Promise.resolve(null);
    row.status = 'COMPLETED';
    row.end_time = finish.end_time;
    row.total_foreground_minutes = finish.minutes;
    return Promise.resolve({ ...row });
  }

  remove(
    id: string,
    chapterId: string,
    removal: { removed_by: string; removed_at: string },
  ) {
    const row = this.kept().find(
      (r) => r.id === id && r.chapter_id === chapterId,
    );
    if (!row) return Promise.resolve(false);
    Object.assign(row, removal);
    return Promise.resolve(true);
  }
}

describe('StudyTimerService', () => {
  let table: SessionTable;
  let rbac: { isIncluded: jest.Mock; memberHasAnyPermission: jest.Mock };
  let timer: StudyTimerService;

  beforeEach(() => {
    table = new SessionTable();
    rbac = {
      isIncluded: jest.fn().mockResolvedValue(true),
      memberHasAnyPermission: jest.fn(
        (_chapter: string, userId: string, permissions: string[]) =>
          Promise.resolve(
            userId === HOLDER &&
              permissions.includes(SystemPermissions.STUDY_HOURS_MANAGE),
          ),
      ),
    };
    timer = new StudyTimerService(table, rbac as never);
  });

  describe('start', () => {
    it('starts at the server’s time, with no place and no points', async () => {
      const session = await timer.start(MEMBER, CHAPTER, after(0));

      expect(session).toMatchObject({
        user_id: MEMBER,
        chapter_id: CHAPTER,
        status: 'ACTIVE',
        start_time: STARTED,
        geofence_id: null,
        points_awarded: false,
      });
    });

    it('answers the timer already running, and keeps its start', async () => {
      const first = await timer.start(MEMBER, CHAPTER, after(0));
      const again = await timer.start(MEMBER, CHAPTER, after(40));

      expect(again.id).toBe(first.id);
      expect(again.start_time).toBe(STARTED);
      expect(table.rows).toHaveLength(1);
    });

    it('shows both devices one timer when they start at once', async () => {
      const [phone, web] = await Promise.all([
        timer.start(MEMBER, CHAPTER, after(0)),
        timer.start(MEMBER, CHAPTER, after(0, 1)),
      ]);

      expect(table.rows).toHaveLength(1);
      expect(web.id).toBe(phone.id);
    });

    it('settles a timer left running past three hours, then starts a new one', async () => {
      await timer.start(MEMBER, CHAPTER, after(0));
      const next = await timer.start(MEMBER, CHAPTER, after(20 * 60));

      expect(table.rows).toHaveLength(2);
      expect(table.rows[0]).toMatchObject({
        status: 'COMPLETED',
        total_foreground_minutes: 180,
        end_time: after(180).toISOString(),
      });
      expect(next).toMatchObject({
        status: 'ACTIVE',
        start_time: after(20 * 60).toISOString(),
      });
    });

    it('refuses someone their roles leave out of study hours', async () => {
      rbac.isIncluded.mockResolvedValue(false);

      await expect(timer.start(MEMBER, CHAPTER, after(0))).rejects.toThrow(
        new NotAllowedError("You're not included in study hours."),
      );
      expect(rbac.isIncluded).toHaveBeenCalledWith(
        CHAPTER,
        MEMBER,
        'study_hours',
      );
      expect(table.rows).toHaveLength(0);
    });

    it.each(inclusionCases('study_hours'))(
      'reads $who as able to start: $included',
      async ({ roles, roleIds, included }) => {
        const inclusions = new RoleInclusions(roles);
        rbac.isIncluded.mockImplementation(
          async (_chapter: string, _user: string, area: RoleArea) =>
            inclusions.includes(area, roleIds),
        );
        const start = timer.start(MEMBER, CHAPTER, after(0));
        if (included) await start;
        else await expect(start).rejects.toThrow(NotAllowedError);
        expect(table.rows).toHaveLength(included ? 1 : 0);
      },
    );

    it('passes on a failure that is not a second start', async () => {
      jest
        .spyOn(table, 'create')
        .mockRejectedValue(
          Object.assign(new Error('connection reset'), { code: '08006' }),
        );

      await expect(timer.start(MEMBER, CHAPTER, after(0))).rejects.toThrow(
        'connection reset',
      );
    });
  });

  describe('stop', () => {
    it('counts the whole minutes it ran', async () => {
      await timer.start(MEMBER, CHAPTER, after(0));

      await expect(
        timer.stop(MEMBER, CHAPTER, after(47, 59)),
      ).resolves.toMatchObject({
        status: 'COMPLETED',
        total_foreground_minutes: 47,
        end_time: after(47, 59).toISOString(),
      });
    });

    it.each([
      ['just under three hours', after(179, 59), 179, after(179, 59)],
      ['at three hours', after(180), 180, after(180)],
      ['forgotten overnight', after(11 * 60), 180, after(180)],
    ])('%s', async (_name, stoppedAt, minutes, ended) => {
      await timer.start(MEMBER, CHAPTER, after(0));

      await expect(
        timer.stop(MEMBER, CHAPTER, stoppedAt),
      ).resolves.toMatchObject({
        total_foreground_minutes: minutes,
        end_time: ended.toISOString(),
      });
    });

    it('never counts less than nothing when two servers’ clocks differ', async () => {
      await timer.start(MEMBER, CHAPTER, after(0, 5));

      await expect(
        timer.stop(MEMBER, CHAPTER, after(0)),
      ).resolves.toMatchObject({ total_foreground_minutes: 0 });
    });

    it('answers the first stop’s minutes when two devices stop at once', async () => {
      await timer.start(MEMBER, CHAPTER, after(0));
      const [first, second] = await Promise.all([
        timer.stop(MEMBER, CHAPTER, after(30)),
        timer.stop(MEMBER, CHAPTER, after(31)),
      ]);

      expect(first.total_foreground_minutes).toBe(30);
      expect(second.total_foreground_minutes).toBe(30);
    });

    it('says so when nothing is running', async () => {
      await expect(timer.stop(MEMBER, CHAPTER, after(0))).rejects.toThrow(
        new NotFoundError('Your timer is not running.'),
      );
    });

    it('stops only the caller’s own timer, in this chapter', async () => {
      await timer.start(MEMBER, CHAPTER, after(0));

      await expect(timer.stop(OTHER, CHAPTER, after(10))).rejects.toThrow(
        NotFoundError,
      );
      await expect(timer.stop(MEMBER, 'chapter-2', after(10))).rejects.toThrow(
        NotFoundError,
      );
      expect(table.rows[0].status).toBe('ACTIVE');
    });
  });

  describe('running', () => {
    it('is the running session, and null once three hours are up', async () => {
      await timer.start(MEMBER, CHAPTER, after(0));

      await expect(
        timer.running(MEMBER, CHAPTER, after(179)),
      ).resolves.toMatchObject({ status: 'ACTIVE' });
      await expect(
        timer.running(MEMBER, CHAPTER, after(180)),
      ).resolves.toBeNull();
      expect(table.rows[0]).toMatchObject({
        status: 'COMPLETED',
        total_foreground_minutes: 180,
      });
    });

    it('is null when none is', async () => {
      await expect(
        timer.running(MEMBER, CHAPTER, after(0)),
      ).resolves.toBeNull();
    });
  });

  describe('taking a session off', () => {
    const stopped = (overrides: Partial<StudySession> = {}) =>
      sessionRow({
        status: 'COMPLETED',
        end_time: after(60).toISOString(),
        total_foreground_minutes: 60,
        ...overrides,
      });

    it.each([
      ['its own member', MEMBER],
      ['whoever manages study hours', HOLDER],
    ])('by %s: the row stays and says who', async (_name, caller) => {
      table.rows = [stopped()];

      await timer.remove('session-1', CHAPTER, caller, after(90));

      expect(table.rows).toHaveLength(1);
      expect(table.rows[0]).toMatchObject({
        removed_by: caller,
        removed_at: after(90).toISOString(),
        total_foreground_minutes: 60,
      });
      await expect(timer.list(MEMBER, CHAPTER)).resolves.toEqual([]);
    });

    it('by anyone else reads the same as a session that isn’t there', async () => {
      table.rows = [stopped()];
      const missing = new NotFoundError('Study session not found');

      await expect(
        timer.remove('session-1', CHAPTER, OTHER, after(90)),
      ).rejects.toThrow(missing);
      await expect(
        timer.remove('session-9', CHAPTER, HOLDER, after(90)),
      ).rejects.toThrow(missing);
      await expect(
        timer.remove('session-1', 'chapter-2', MEMBER, after(90)),
      ).rejects.toThrow(missing);
      expect(table.rows[0].removed_at).toBeNull();
    });

    it('tells no one else that a session earned points or is running', async () => {
      // The refusals below would say whose it is and what state it is in.
      table.rows = [stopped({ points_awarded: true })];
      await expect(
        timer.remove('session-1', CHAPTER, OTHER, after(90)),
      ).rejects.toThrow(NotFoundError);

      table.rows = [sessionRow()];
      await expect(
        timer.remove('session-1', CHAPTER, OTHER, after(10)),
      ).rejects.toThrow(NotFoundError);
    });

    it('is refused for a session that earned points', async () => {
      table.rows = [stopped({ points_awarded: true, geofence_id: 'zone-1' })];

      await expect(
        timer.remove('session-1', CHAPTER, MEMBER, after(90)),
      ).rejects.toThrow(
        new ConflictError(
          'These hours earned points, so they can’t be taken off.',
        ),
      );
      expect(table.rows[0].removed_at).toBeNull();
    });

    it('is refused while the timer runs', async () => {
      table.rows = [sessionRow()];

      await expect(
        timer.remove('session-1', CHAPTER, MEMBER, after(10)),
      ).rejects.toThrow(new ConflictError('This timer is still running.'));
      expect(table.rows[0]).toMatchObject({
        status: 'ACTIVE',
        removed_at: null,
      });
    });

    it('settles a timer that ran out before taking it off, so another can start', async () => {
      table.rows = [sessionRow()];

      await timer.remove('session-1', CHAPTER, MEMBER, after(300));

      expect(table.rows[0]).toMatchObject({
        status: 'COMPLETED',
        total_foreground_minutes: 180,
        removed_by: MEMBER,
      });
      await expect(
        timer.start(MEMBER, CHAPTER, after(301)),
      ).resolves.toMatchObject({ status: 'ACTIVE' });
    });

    it('is a 404 the second time', async () => {
      table.rows = [stopped()];
      await timer.remove('session-1', CHAPTER, MEMBER, after(90));

      await expect(
        timer.remove('session-1', CHAPTER, MEMBER, after(91)),
      ).rejects.toThrow(NotFoundError);
    });
  });
});
