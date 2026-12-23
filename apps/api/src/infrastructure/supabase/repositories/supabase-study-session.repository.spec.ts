import { SupabaseStudySessionRepository } from './supabase-study-session.repository';
import {
  CHAPTER_B,
  USER_SHARED,
  createTenantHarness,
  inA,
  inB,
  type Row,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for `study_sessions`, the solo timer's rows (#8758). The same
 * member can be timing in two chapters at once, so every read and write here
 * names both the member and the chapter.
 */

const RUNNING_A = '0a000000-0000-4000-8000-000000000110';
const RUNNING_B = '0b000000-0000-4000-8000-000000000110';
const DONE_A = '0a000000-0000-4000-8000-000000000111';
const DONE_B = '0b000000-0000-4000-8000-000000000111';
const REMOVED_A = '0a000000-0000-4000-8000-000000000112';
const REMOVED_B = '0b000000-0000-4000-8000-000000000112';

const row = (columns: Row): Row => ({
  user_id: USER_SHARED,
  geofence_id: null,
  status: 'COMPLETED',
  start_time: '2026-12-15T18:00:00.000Z',
  end_time: '2026-12-15T19:30:00.000Z',
  last_heartbeat_at: '2026-12-15T19:30:00.000Z',
  paused_at: null,
  total_foreground_minutes: 90,
  points_awarded: false,
  removed_at: null,
  removed_by: null,
  created_at: '2026-12-15T18:00:00.000Z',
  ...columns,
});
const RUNNING = {
  status: 'ACTIVE',
  start_time: '2026-12-20T18:00:00.000Z',
  end_time: null,
  last_heartbeat_at: '2026-12-20T18:00:00.000Z',
  total_foreground_minutes: 0,
};
const REMOVED = {
  start_time: '2026-12-18T18:00:00.000Z',
  removed_at: '2026-12-19T09:00:00.000Z',
  removed_by: USER_SHARED,
};

const seed = () => ({
  study_sessions: [
    inA(row({ id: DONE_A })),
    inB(row({ id: DONE_B })),
    inA(row({ id: REMOVED_A, ...REMOVED })),
    inB(row({ id: REMOVED_B, ...REMOVED })),
    inA(row({ id: RUNNING_A, ...RUNNING })),
    inB(row({ id: RUNNING_B, ...RUNNING })),
  ],
});

describe('SupabaseStudySessionRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseStudySessionRepository;

  beforeEach(() => {
    harness = createTenantHarness({ tables: seed() });
    repo = new SupabaseStudySessionRepository(harness.client);
  });

  const stored = (id: string) =>
    harness.rows('study_sessions').find((session) => session.id === id);

  it('findActiveByUserAndChapter does not return the timer running in another chapter', async () => {
    const session = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findActiveByUserAndChapter(USER_SHARED, CHAPTER_B),
    );

    expect(session?.id).toBe(RUNNING_B);
  });

  it('findByUserAndChapter lists the caller chapter sessions, newest first, without one taken off', async () => {
    const sessions = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByUserAndChapter(USER_SHARED, CHAPTER_B),
    );

    expect(sessions.map((s) => s.id)).toEqual([RUNNING_B, DONE_B]);
  });

  it('findById reads a session of the chapter only, and not one taken off', async () => {
    const find = (id: string) =>
      harness.expectTenantScoped(CHAPTER_B, () => repo.findById(id, CHAPTER_B));

    expect((await find(DONE_B))?.id).toBe(DONE_B);
    expect(await find(DONE_A)).toBeNull();
    expect(await find(REMOVED_B)).toBeNull();
  });

  it('create writes the session under the caller chapter', async () => {
    const created = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.create({
        id: '0b000000-0000-4000-8000-000000000113',
        chapter_id: CHAPTER_B,
        user_id: USER_SHARED,
        status: 'ACTIVE',
        start_time: '2026-12-21T10:00:00.000Z',
        last_heartbeat_at: '2026-12-21T10:00:00.000Z',
        total_foreground_minutes: 0,
      }),
    );

    expect(created.chapter_id).toBe(CHAPTER_B);
  });

  describe('finish', () => {
    const finish = { end_time: '2026-12-20T19:05:00.000Z', minutes: 65 };

    it('stops the running session with its minutes, in the caller chapter alone', async () => {
      const finished = await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.finish(RUNNING_B, CHAPTER_B, finish),
      );

      expect(finished).toMatchObject({
        id: RUNNING_B,
        status: 'COMPLETED',
        end_time: finish.end_time,
        total_foreground_minutes: 65,
      });
      expect(stored(RUNNING_A)?.status).toBe('ACTIVE');
    });

    it('refuses a session id that belongs to another chapter', async () => {
      const finished = await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.finish(RUNNING_A, CHAPTER_B, finish),
      );

      expect(finished).toBeNull();
      expect(stored(RUNNING_A)?.status).toBe('ACTIVE');
    });

    it('changes nothing once another device has stopped it', async () => {
      await repo.finish(RUNNING_B, CHAPTER_B, finish);

      const second = await repo.finish(RUNNING_B, CHAPTER_B, {
        end_time: '2026-12-20T20:00:00.000Z',
        minutes: 120,
      });

      expect(second).toBeNull();
      expect(stored(RUNNING_B)).toMatchObject({
        end_time: finish.end_time,
        total_foreground_minutes: 65,
      });
    });
  });

  describe('remove', () => {
    const removal = {
      removed_by: USER_SHARED,
      removed_at: '2026-12-21T09:00:00.000Z',
    };

    it('takes a session off and keeps its row and its minutes', async () => {
      const removed = await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.remove(DONE_B, CHAPTER_B, removal),
      );

      expect(removed).toBe(true);
      expect(stored(DONE_B)).toMatchObject({
        ...removal,
        total_foreground_minutes: 90,
      });
      expect(stored(DONE_A)?.removed_at).toBeNull();
    });

    it('refuses a session id that belongs to another chapter', async () => {
      const removed = await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.remove(DONE_A, CHAPTER_B, removal),
      );

      expect(removed).toBe(false);
      expect(stored(DONE_A)?.removed_at).toBeNull();
    });

    it('leaves who took it off first', async () => {
      const removed = await repo.remove(REMOVED_B, CHAPTER_B, removal);

      expect(removed).toBe(false);
      expect(stored(REMOVED_B)?.removed_at).toBe(REMOVED.removed_at);
    });
  });
});
