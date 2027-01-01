// The scheduled sweeps against a real PostgREST, for what the unit specs can't
// see: that each candidate read skips a chapter that turned the module off,
// through an inner join on the chapter, and keeps one that never set the key.
//
// Run: `npm run test:integration -w apps/api` (needs a local Supabase stack;
// skips cleanly without one). CI runs it on every API change
// (docs/guides/testing.md §6a).

import { randomUUID } from 'node:crypto';
import { SupabaseScheduledJobsRepository } from '../../src/infrastructure/supabase/repositories/supabase-scheduled-jobs.repository';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import { createServiceRoleClient, describeIntegration } from './stack';

// Far ahead, so no other row in the database falls in the windows read.
const DAY = '2061-03-02';
const at = (time: string) => `${DAY}T${time}:00.000Z`;

describeIntegration('Sweeps skip a module that is off', () => {
  let supabase: FrappSupabaseClient;
  let sweeps: SupabaseScheduledJobsRepository;
  const userId = randomUUID();
  /** `neverSet` has no key for these modules, `on` says true, `off` false. */
  const chapters = {
    neverSet: randomUUID(),
    on: randomUUID(),
    off: randomUUID(),
  };
  const ids: string[] = Object.values(chapters);

  const assertOk = (label: string, error: { message: string } | null) => {
    if (error) throw new Error(`seed ${label}: ${error.message}`);
  };
  const perChapter = (row: Record<string, unknown>) =>
    ids.map((chapter_id) => ({ chapter_id, ...row })) as never;
  const modules = (on: boolean) => ({ tasks: on, events: on, rush: on });

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    sweeps = new SupabaseScheduledJobsRepository(supabase);
    assertOk(
      'users',
      (
        await supabase.from('users').insert({
          id: userId,
          supabase_auth_id: randomUUID(),
          email: `off-${userId}@example.test`,
          display_name: 'Off',
        } as never)
      ).error,
    );
    assertOk(
      'chapters',
      (
        await supabase.from('chapters').insert(
          [
            { id: chapters.neverSet, enabled_modules: { chat: true } },
            { id: chapters.on, enabled_modules: modules(true) },
            { id: chapters.off, enabled_modules: modules(false) },
          ].map((chapter) => ({
            ...chapter,
            name: 'Modules',
            university: 'Integration Test University',
          })) as never,
        )
      ).error,
    );
    assertOk(
      'events',
      (
        await supabase.from('events').insert(
          perChapter({
            name: 'Chapter meeting',
            start_time: at('10:00'),
            end_time: at('11:00'),
            is_mandatory: true,
          }),
        )
      ).error,
    );
    const task = { title: 'Sweep', assignee_id: userId, created_by: userId };
    assertOk(
      'tasks',
      (
        await supabase
          .from('tasks')
          .insert(perChapter({ ...task, due_date: DAY }))
      ).error,
    );
    assertOk(
      'timed tasks',
      (
        await supabase
          .from('tasks')
          .insert(perChapter({ ...task, due_date: DAY, due_at: at('12:00') }))
      ).error,
    );
    assertOk(
      'task_series',
      (
        await supabase.from('task_series').insert(
          perChapter({
            ...task,
            recurrence_rule: 'FREQ=WEEKLY;INTERVAL=1;BYDAY=MO;TZID=UTC',
            first_due_date: DAY,
            next_due_date: DAY,
            latest_due_at: at('12:00'),
          }),
        )
      ).error,
    );
    assertOk(
      'rush_candidates',
      (
        await supabase.from('rush_candidates').insert(
          perChapter({
            display_name: 'Prospect',
            created_by: userId,
            owner_id: userId,
            follow_up_on: DAY,
            follow_up_user_id: userId,
          }),
        )
      ).error,
    );
  });

  afterAll(async () => {
    if (!supabase) return;
    await supabase.from('chapters').delete().in('id', ids);
    await supabase.from('users').delete().eq('id', userId);
  });

  it.each<[string, () => Promise<{ chapter_id: string }[]>]>([
    [
      'events to remind about',
      () =>
        sweeps.findEventsStartingBetween(
          new Date(at('09:30')),
          new Date(at('10:30')),
        ),
    ],
    [
      'tasks due on a day',
      () => sweeps.findIncompleteTasksDueBetween(DAY, DAY),
    ],
    [
      'tasks due at a time',
      () =>
        sweeps.findIncompleteTimedTasksDueBetween(
          new Date(at('11:00')),
          new Date(at('13:00')),
        ),
    ],
    [
      'repeating tasks',
      () => sweeps.findDueTaskSeries(new Date(at('13:00')), 1000),
    ],
    [
      'recruitment follow-ups',
      () => sweeps.findRushFollowUpsDueBetween(DAY, DAY),
    ],
    ['owned prospects', () => sweeps.findOwnedOpenRushCandidates()],
  ])('reads %s', async (_what, read) => {
    const found = (await read()).filter((row) => ids.includes(row.chapter_id));
    expect(found.map((row) => row.chapter_id).sort()).toEqual(
      [chapters.neverSet, chapters.on].sort(),
    );
    // The join adds nothing to the row.
    for (const row of found) expect(row).not.toHaveProperty('chapters');
  });

  it('reads an event to close with whether its chapter has Events off', async () => {
    const found = await sweeps.findEventsPendingAutoAbsent(
      new Date(at('10:30')),
      new Date(at('11:30')),
    );
    const offs = found
      .filter((row) => ids.includes(row.chapter_id))
      .map((row) => [row.chapter_id, row.events_off]);
    expect(Object.fromEntries(offs)).toEqual({
      [chapters.neverSet]: false,
      [chapters.on]: false,
      [chapters.off]: true,
    });
  });

  it('gives other chapters their copies however long one that is off has been waiting', async () => {
    // Long past, so nothing else in the database is due before these.
    const first = (chapter: string, time: string) =>
      supabase
        .from('task_series')
        .update({ latest_due_at: `1961-03-02T${time}:00.000Z` } as never)
        .eq('chapter_id', chapter);
    assertOk('off waits longest', (await first(chapters.off, '10:00')).error);
    assertOk('never set', (await first(chapters.neverSet, '11:00')).error);
    assertOk('on', (await first(chapters.on, '12:00')).error);
    // As many as the run takes: the one that is off must not use a place.
    const found = await sweeps.findDueTaskSeries(
      new Date('1961-03-02T13:00:00.000Z'),
      2,
    );
    expect(found.map((row) => row.chapter_id)).toEqual([
      chapters.neverSet,
      chapters.on,
    ]);
  });
});
