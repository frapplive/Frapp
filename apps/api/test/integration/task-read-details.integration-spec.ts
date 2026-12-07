// Everything a task read attaches, in one request (`task_read_details`,
// #5746), against a real Postgres and PostgREST.
//
// The unit specs prove what the service makes of the answer. This proves what
// the function itself returns: each key as the by-id reads it replaced served
// it (subtasks, photos, series, groups and every copy's state), the newest
// request for more time on each task, the open task a task was claimed from,
// the live names of what a task follows and where a group went (none for a
// deleted one), and nothing of another chapter.
//
// Run: `npm run test:integration -w apps/api` (needs a local Supabase stack
// with `20261207125430` applied; skips cleanly without a stack).

import { randomUUID } from 'node:crypto';
import { SupabaseTaskRepository } from '../../src/infrastructure/supabase/repositories/supabase-task.repository';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import { TaskStatus } from '../../src/domain/entities/task.entity';
import type { Task } from '../../src/domain/entities/task.entity';
import { createServiceRoleClient, describeIntegration } from './stack';

describeIntegration(
  'A task read’s details in one request against live PostgREST (#5746)',
  () => {
    let supabase: FrappSupabaseClient;
    let tasks: SupabaseTaskRepository;
    const chapterId = randomUUID();
    const otherChapterId = randomUUID();
    const officerId = randomUUID();
    const memberId = randomUUID();
    const roleId = randomUUID();
    const tierId = randomUUID();
    const chapterGroupId = randomUUID();
    let solo: Task;
    let repeating: Task;
    let copies: Task[];
    let seriesId: string;
    let postingId: string;

    const ok = <T>(
      label: string,
      result: { data: T; error: unknown },
    ): NonNullable<T> => {
      if (result.error) {
        throw new Error(`${label}: ${JSON.stringify(result.error)}`);
      }
      return result.data as NonNullable<T>;
    };

    const insertTask = async (row: Partial<Task>): Promise<Task> =>
      ok(
        'task',
        await supabase
          .from('tasks')
          .insert({
            chapter_id: chapterId,
            title: 'Task',
            assignee_id: memberId,
            created_by: officerId,
            due_date: '2026-12-01',
            status: TaskStatus.TODO,
            ...row,
          })
          .select()
          .single(),
      );

    beforeAll(async () => {
      supabase = createServiceRoleClient();
      tasks = new SupabaseTaskRepository(supabase);
      ok(
        'chapters',
        await supabase.from('chapters').insert([
          { id: chapterId, name: 'Details', university: 'U' },
          { id: otherChapterId, name: 'Elsewhere', university: 'U' },
        ]),
      );
      for (const id of [officerId, memberId]) {
        ok(
          'user',
          await supabase.from('users').insert({
            id,
            supabase_auth_id: randomUUID(),
            email: `${id}@example.test`,
            display_name: id === officerId ? 'Officer' : 'Member',
          }),
        );
      }
      ok(
        'role',
        await supabase
          .from('roles')
          .insert({ id: roleId, chapter_id: chapterId, name: 'Rush chair' }),
      );
      ok(
        'tier',
        await supabase.from('role_tiers').insert({
          id: tierId,
          chapter_id: chapterId,
          position: 1,
          name: 'Exec board',
        }),
      );
      ok(
        'chapter group',
        await supabase.from('chapter_groups').insert({
          id: chapterGroupId,
          chapter_id: chapterId,
          kind: 'class_year',
          class_year: 2029,
          name: 'Fall 2026',
        }),
      );

      // A one-person task with two steps, a reference and a proof photo,
      // followed by the tier, and two requests for more time.
      solo = await insertTask({
        title: 'Solo',
        followed_by: `tier:${tierId}`,
      });
      ok(
        'subtasks',
        await supabase.from('task_subtasks').insert([
          {
            task_id: solo.id,
            chapter_id: chapterId,
            title: 'Second',
            position: 1,
          },
          {
            task_id: solo.id,
            chapter_id: chapterId,
            title: 'First',
            position: 0,
          },
        ]),
      );
      ok(
        'photos',
        await supabase.from('task_photos').insert([
          {
            task_id: solo.id,
            chapter_id: chapterId,
            kind: 'proof',
            storage_path: 'proof.jpg',
            position: 0,
          },
          {
            task_id: solo.id,
            chapter_id: chapterId,
            kind: 'reference',
            storage_path: 'ref.jpg',
            position: 0,
          },
        ]),
      );
      ok(
        'requests',
        await supabase.from('task_extension_requests').insert([
          {
            chapter_id: chapterId,
            task_id: solo.id,
            requester_id: memberId,
            reason: 'First ask',
            from_due_date: '2026-12-01',
            to_due_date: '2026-12-02',
            status: 'declined',
            decided_at: '2026-11-20T00:00:00.000Z',
            created_at: '2026-11-19T00:00:00.000Z',
          },
          {
            chapter_id: chapterId,
            task_id: solo.id,
            requester_id: memberId,
            reason: 'Second ask',
            from_due_date: '2026-12-01',
            to_due_date: '2026-12-03',
            status: 'pending',
            created_at: '2026-11-21T00:00:00.000Z',
          },
        ]),
      );

      // A repeating task, followed by a chapter group, claimed from a posting.
      seriesId = ok(
        'series',
        await supabase
          .from('task_series')
          .insert({
            chapter_id: chapterId,
            created_by: officerId,
            title: 'Weekly',
            assignee_id: memberId,
            recurrence_rule: 'FREQ=WEEKLY',
            first_due_date: '2026-12-01',
            next_due_date: '2026-12-08',
            latest_due_at: '2026-12-01T00:00:00.000Z',
          })
          .select('id')
          .single(),
      ).id;
      repeating = await insertTask({
        title: 'Weekly',
        series_id: seriesId,
        followed_by: `group:${chapterGroupId}`,
      });
      postingId = ok(
        'posting',
        await supabase
          .from('open_tasks')
          .insert({
            chapter_id: chapterId,
            created_by: officerId,
            title: 'Weekly',
            due_date: '2026-12-01',
            status: 'claimed',
            claimed_task_id: repeating.id,
          })
          .select('id')
          .single(),
      ).id;

      // A group for the role: two copies, one done.
      copies = await tasks.createGroup({
        chapter_id: chapterId,
        created_by: officerId,
        audience: 'role',
        target_id: roleId,
        target_name: 'Rush committee',
        assignee_ids: [officerId, memberId],
        title: 'Table at the fair',
        description: null,
        due_date: '2026-12-01',
        due_at: null,
        point_reward: null,
        proof_kind: 'none',
        subtask_titles: [],
        attachments: [],
      });
      ok(
        'done copy',
        await supabase
          .from('tasks')
          .update({
            status: TaskStatus.COMPLETED,
            completed_at: '2026-11-18T00:00:00.000Z',
          })
          .eq('id', copies[0].id),
      );
    });

    afterAll(async () => {
      if (!supabase) return;
      await supabase
        .from('chapters')
        .delete()
        .in('id', [chapterId, otherChapterId]);
      await supabase.from('users').delete().in('id', [officerId, memberId]);
    });

    it('reads each key as the by-id reads it replaced served it', async () => {
      const ids = [solo.id, repeating.id, copies[1].id];
      const details = await tasks.readTaskDetails(chapterId, ids);
      const groupId = copies[0].group_id!;

      expect(details.subtasks).toEqual(
        await tasks.findSubtasks(chapterId, ids),
      );
      expect(details.subtasks.map((row) => row.title)).toEqual([
        'First',
        'Second',
      ]);
      expect(details.photos).toEqual(await tasks.findPhotos(chapterId, ids));
      expect(details.photos.map((row) => row.kind)).toEqual([
        'reference',
        'proof',
      ]);
      expect(details.series).toEqual(
        await tasks.findSeries(chapterId, [seriesId]),
      );
      expect(details.groups).toEqual(
        await tasks.findGroups(chapterId, [groupId]),
      );
      expect(details.copy_states).toEqual(
        await tasks.findGroupCopyStates(chapterId, [groupId]),
      );
      expect(details.copy_states).toHaveLength(2);
    });

    it('reads the newest request on each task, and the posting it was claimed from', async () => {
      const details = await tasks.readTaskDetails(chapterId, [
        solo.id,
        repeating.id,
      ]);

      expect(details.extensions.map((row) => row.reason)).toEqual([
        'Second ask',
      ]);
      const { data: newest } = await supabase
        .from('task_extension_requests')
        .select('*')
        .eq('task_id', solo.id)
        .eq('reason', 'Second ask')
        .single();
      expect(details.extensions[0]).toEqual(newest);
      expect(details.claimed_from).toEqual([
        { id: postingId, claimed_task_id: repeating.id },
      ]);
    });

    it('names what each task follows and where its group went, live', async () => {
      const ids = [solo.id, repeating.id, copies[1].id];
      const names = (await tasks.readTaskDetails(chapterId, ids)).names;

      expect(new Map(names.map((row) => [row.id, row.name]))).toEqual(
        new Map([
          [tierId, 'Exec board'],
          [chapterGroupId, 'Fall 2026'],
          [roleId, 'Rush chair'],
        ]),
      );

      ok('delete role', await supabase.from('roles').delete().eq('id', roleId));
      const after = (await tasks.readTaskDetails(chapterId, ids)).names;
      expect(after.map((row) => row.id)).not.toContain(roleId);
    });

    it('reads nothing of another chapter, nor for no tasks', async () => {
      const empty = {
        subtasks: [],
        photos: [],
        series: [],
        groups: [],
        copy_states: [],
        claimed_from: [],
        extensions: [],
        names: [],
      };
      expect(
        await tasks.readTaskDetails(otherChapterId, [
          solo.id,
          repeating.id,
          copies[1].id,
        ]),
      ).toEqual(empty);
      expect(await tasks.readTaskDetails(chapterId, [])).toEqual(empty);
    });
  },
);
