/**
 * One counted chat reminder (#6485): a member mentioned a task in a message
 * and its assignee was pinged. Written only through `record_task_reminder`
 * (`20261201185031_task_reminders.sql`), which holds the hourly limit.
 */
export interface TaskReminder {
  id: string;
  chapter_id: string;
  task_id: string;
  sender_id: string | null;
  assignee_id: string | null;
  message_id: string | null;
  /** Set on a copy of a task for everyone: the limit is per sender per group. */
  group_id: string | null;
  created_at: string;
}
