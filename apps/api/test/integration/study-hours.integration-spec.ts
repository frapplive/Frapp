// Study hours through real PostgREST (#8758; `spec/behavior/study-hours.md`).
//
// The PGlite tier (`scripts/pglite/tiers/study-hours.mjs`, run by CI) proves
// what the SQL counts, and the unit suites mock everything past the
// repositories. What neither can show is here: that the repositories' named
// arguments and filters are ones PostgREST takes, that two devices starting a
// timer at the same moment get one, and that two people setting hours for the
// same members at the same moment leave each with one amount.
//
// Run: `npm run test:integration -w apps/api` (needs a local Supabase stack;
// skips cleanly without one). CI runs it in the advisory `api-integration-tests` job (docs/guides/testing.md §6a).

import { randomUUID } from 'node:crypto';
import { StudyTimerService } from '../../src/application/services/study-timer.service';
import { SupabaseStudyHoursRepository } from '../../src/infrastructure/supabase/repositories/supabase-study-hours.repository';
import { SupabaseStudySessionRepository } from '../../src/infrastructure/supabase/repositories/supabase-study-session.repository';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import { createServiceRoleClient, describeIntegration } from './stack';

const EVERYTHING = { from: null, to: null, timeZone: 'UTC' };

describeIntegration('Study hours', () => {
  let supabase: FrappSupabaseClient;
  let hours: SupabaseStudyHoursRepository;
  let sessions: SupabaseStudySessionRepository;
  let timer: StudyTimerService;

  const chapterId = randomUUID();
  const chairId = randomUUID();
  const memberIds = Array.from({ length: 6 }, () => randomUUID());
  const [first, second, third, fourth] = memberIds;

  const assertOk = (label: string, error: { message: string } | null) => {
    if (error) throw new Error(`seed ${label}: ${error.message}`);
  };

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    hours = new SupabaseStudyHoursRepository(supabase);
    sessions = new SupabaseStudySessionRepository(supabase);
    timer = new StudyTimerService(sessions, {
      isAlumni: () => Promise.resolve(false),
      memberHasAnyPermission: () => Promise.resolve(false),
    } as never);

    assertOk(
      'chapters',
      (
        await supabase.from('chapters').insert({
          id: chapterId,
          name: `study-${chapterId.slice(0, 8)}`,
          university: 'Integration Test University',
        } as never)
      ).error,
    );
    assertOk(
      'users',
      (
        await supabase.from('users').insert(
          [chairId, ...memberIds].map((id) => ({
            id,
            supabase_auth_id: randomUUID(),
            email: `study-${id}@example.test`,
            display_name: 'Study',
          })) as never,
        )
      ).error,
    );
  });

  afterAll(async () => {
    if (!supabase) return;
    // Sessions and requirements go with the chapter.
    await supabase.from('chapters').delete().eq('id', chapterId);
    await supabase
      .from('users')
      .delete()
      .in('id', [chairId, ...memberIds]);
  });

  it('starts one timer when two devices start at the same moment, and stops it once', async () => {
    const startedAt = new Date(Date.now() - 30 * 60 * 1000);
    const starts = await Promise.all(
      Array.from({ length: 6 }, () => timer.start(first, chapterId, startedAt)),
    );
    expect(new Set(starts.map(({ id }) => id)).size).toBe(1);

    const stops = await Promise.all([
      timer.stop(first, chapterId, new Date(startedAt.getTime() + 20 * 60_000)),
      timer.stop(first, chapterId, new Date(startedAt.getTime() + 25 * 60_000)),
    ]);
    expect(stops[0].total_foreground_minutes).toBe(
      stops[1].total_foreground_minutes,
    );

    const [entry, ...more] = await hours.entries(chapterId, EVERYTHING, [
      first,
    ]);
    expect(more).toEqual([]);
    expect(entry).toMatchObject({
      kind: 'alone',
      id: starts[0].id,
      user_id: first,
      minutes: stops[0].total_foreground_minutes,
    });

    await timer.remove(starts[0].id, chapterId, first);
    await expect(
      hours.entries(chapterId, EVERYTHING, [first]),
    ).resolves.toEqual([]);
    await expect(sessions.findById(starts[0].id, chapterId)).resolves.toBe(
      null,
    );
  });

  it('counts a timer left running once its three hours are up', async () => {
    await timer.start(
      second,
      chapterId,
      new Date(Date.now() - 5 * 60 * 60 * 1000),
    );

    await expect(hours.totals(chapterId, EVERYTHING)).resolves.toEqual({
      hosted_sessions: 0,
      members: [{ user_id: second, sessions: 1, minutes: 180 }],
    });
  });

  it('leaves each member one amount when two people set the same members at once', async () => {
    const set = (minutes: number, userIds: string[]) =>
      hours.setRequirements(chapterId, {
        userIds,
        minutes,
        kind: 'weekly',
        dueOn: null,
        week: '2026-12-20',
        today: '2026-12-22',
        setBy: chairId,
      });
    await Promise.all([
      set(120, memberIds),
      set(180, [...memberIds].reverse()),
      set(240, memberIds),
    ]);

    const standing = await hours.requirements(chapterId, {
      week: '2026-12-20',
    });
    expect(standing.map(({ user_id }) => user_id).sort()).toEqual(
      [...memberIds].sort(),
    );
    // Whoever saved last, it is the same person for everyone.
    expect(new Set(standing.map(({ minutes }) => minutes)).size).toBe(1);
  });

  it('reads what stood in the week asked for', async () => {
    const change = (
      userId: string,
      week: string,
      minutes: number,
      dueOn: string | null = null,
    ) =>
      hours.setRequirements(chapterId, {
        userIds: [userId],
        minutes,
        kind: dueOn ? 'once' : 'weekly',
        dueOn,
        week,
        today: week,
        setBy: chairId,
      });
    const inWeek = async (week: string) =>
      (await hours.requirements(chapterId, { week }))
        .filter(({ user_id }) => user_id === third || user_id === fourth)
        .map(
          ({ user_id, kind, minutes }) =>
            `${user_id === third ? 'third' : 'fourth'} ${kind} ${minutes}`,
        )
        .sort();

    // Set for the week of the 20th above; changed the week after.
    await change(third, '2026-12-27', 90);
    await change(fourth, '2026-12-27', 600, '2027-01-04');

    const before = await inWeek('2026-12-20');
    expect(before).toHaveLength(2);
    expect(before.every((line) => line.includes('weekly'))).toBe(true);
    await expect(inWeek('2026-12-27')).resolves.toEqual([
      'fourth once 600',
      'third weekly 90',
    ]);
    // The one-time amount was due on Monday the 4th.
    await expect(inWeek('2027-01-03')).resolves.toEqual([
      'fourth once 600',
      'third weekly 90',
    ]);
    await expect(inWeek('2027-01-10')).resolves.toEqual(['third weekly 90']);
    await expect(inWeek('2026-12-13')).resolves.toEqual([]);

    await expect(
      hours.endRequirement(chapterId, third, '2027-01-03'),
    ).resolves.toBe(true);
    await expect(
      hours.endRequirement(chapterId, third, '2027-01-03'),
    ).resolves.toBe(false);
    await expect(
      hours.requirements(chapterId, { userId: third }),
    ).resolves.toMatchObject([
      { starts_on: '2026-12-27', ends_on: '2027-01-03', minutes: 90 },
      { starts_on: '2026-12-20', ends_on: '2026-12-27' },
    ]);
  });
});
