// Task reminders from chat (#6485) against a real PostgREST, for what the unit
// specs can't see: that `record_task_reminder` holds one counted reminder per
// task per sender per window, never counts one message twice, keeps senders
// apart, and that its insert trigger moves `tasks.reminder_count`.
//
// Run: `npm run test:integration -w apps/api` (needs a local Supabase stack;
// skips cleanly without one). CI runs it in the advisory `api-integration-tests` job (docs/guides/testing.md §6a).

import { randomUUID } from 'node:crypto';
import { SupabaseTaskRepository } from '../../src/infrastructure/supabase/repositories/supabase-task.repository';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import { createServiceRoleClient, describeIntegration } from './stack';

describeIntegration('Task reminders against live PostgREST', () => {
  let supabase: FrappSupabaseClient;
  let repo: SupabaseTaskRepository;

  const chapterId = randomUUID();
  const assignee = randomUUID();
  const sender = randomUUID();
  const otherSender = randomUUID();
  const channelId = randomUUID();
  const taskId = randomUUID();
  const messages = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];

  const assertOk = (label: string, error: { message: string } | null) => {
    if (error) throw new Error(`seed ${label}: ${error.message}`);
  };
  const remind = (from: string, message: string, window = 3600) =>
    repo.recordReminder({
      chapter_id: chapterId,
      task_id: taskId,
      group_id: null,
      sender_id: from,
      assignee_id: assignee,
      message_id: message,
      window_seconds: window,
    });
  const count = async () =>
    (
      await supabase
        .from('tasks')
        .select('reminder_count')
        .eq('id', taskId)
        .single()
    ).data?.reminder_count;

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    assertOk(
      'chapters',
      (
        await supabase.from('chapters').insert({
          id: chapterId,
          name: `trem-${chapterId.slice(0, 8)}`,
          university: 'Integration Test University',
        } as never)
      ).error,
    );
    assertOk(
      'users',
      (
        await supabase.from('users').insert(
          [assignee, sender, otherSender].map((id) => ({
            id,
            supabase_auth_id: randomUUID(),
            email: `trem-${id}@example.test`,
            display_name: 'Trem',
          })) as never,
        )
      ).error,
    );
    assertOk(
      'chat_channels',
      (
        await supabase.from('chat_channels').insert({
          id: channelId,
          chapter_id: chapterId,
          name: 'general',
          type: 'PUBLIC',
        } as never)
      ).error,
    );
    assertOk(
      'chat_messages',
      (
        await supabase.from('chat_messages').insert(
          messages.map((id) => ({
            id,
            channel_id: channelId,
            sender_id: sender,
            content: 'reminder',
            type: 'TEXT',
            is_deleted: false,
          })) as never,
        )
      ).error,
    );
    assertOk(
      'tasks',
      (
        await supabase.from('tasks').insert({
          id: taskId,
          chapter_id: chapterId,
          title: 'Book the venue',
          assignee_id: assignee,
          created_by: sender,
          due_date: '2999-01-01',
        } as never)
      ).error,
    );
    repo = new SupabaseTaskRepository(supabase);
  });

  afterAll(async () => {
    if (!supabase) return;
    await supabase.from('task_reminders').delete().eq('chapter_id', chapterId);
    await supabase.from('tasks').delete().eq('id', taskId);
    await supabase.from('chat_messages').delete().in('id', messages);
    await supabase.from('chat_channels').delete().eq('id', channelId);
    await supabase
      .from('users')
      .delete()
      .in('id', [assignee, sender, otherSender]);
    await supabase.from('chapters').delete().eq('id', chapterId);
  });

  it('counts once per task per sender per window, never one message twice, and keeps senders apart', async () => {
    expect(await count()).toBe(0);
    expect(await remind(sender, messages[0])).toBe(true);
    // Inside the hour: the chip draws, nothing counts.
    expect(await remind(sender, messages[1])).toBe(false);
    // Another sender's own hour.
    expect(await remind(otherSender, messages[2])).toBe(true);
    // A retried send is the same message.
    expect(await remind(sender, messages[0], 0)).toBe(false);
    // Past the window it counts again.
    expect(await remind(sender, messages[3], 0)).toBe(true);
    expect(await count()).toBe(3);
  });

  it('holds the limit per sender per group, while one message reminds every copy', async () => {
    const groupId = randomUUID();
    const copies = [randomUUID(), randomUUID()];
    assertOk(
      'task_groups',
      (
        await supabase.from('task_groups').insert({
          id: groupId,
          chapter_id: chapterId,
          created_by: sender,
          audience: 'everyone',
        } as never)
      ).error,
    );
    assertOk(
      'group copies',
      (
        await supabase.from('tasks').insert(
          copies.map((id, i) => ({
            id,
            chapter_id: chapterId,
            title: 'Clean the kitchen',
            assignee_id: i === 0 ? assignee : otherSender,
            created_by: sender,
            due_date: '2999-01-01',
            group_id: groupId,
          })) as never,
        )
      ).error,
    );
    const remindCopy = (copy: string, message: string) =>
      repo.recordReminder({
        chapter_id: chapterId,
        task_id: copy,
        group_id: groupId,
        sender_id: sender,
        assignee_id: assignee,
        message_id: message,
        window_seconds: 3600,
      });
    try {
      // One message reminds both copies.
      expect(await remindCopy(copies[0], messages[0])).toBe(true);
      expect(await remindCopy(copies[1], messages[0])).toBe(true);
      // Another message inside the hour reminds neither copy.
      expect(await remindCopy(copies[1], messages[1])).toBe(false);
    } finally {
      await supabase.from('task_reminders').delete().in('task_id', copies);
      await supabase.from('tasks').delete().in('id', copies);
      await supabase.from('task_groups').delete().eq('id', groupId);
    }
  });
});
