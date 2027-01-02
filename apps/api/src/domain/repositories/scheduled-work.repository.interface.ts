export const SCHEDULED_WORK_REPOSITORY = 'SCHEDULED_WORK_REPOSITORY';

/**
 * The every-minute jobs `scheduled_work_due` answers for (#6061 step 5). Each
 * key's predicate in that function (20261207034842_scheduled_work_due.sql) is
 * copied from the job's own read or claim, which the function names above it;
 * each of those reads points back at the function. The function also answers
 * for `discord_imports`, a job removed with the Discord import (#8715).
 */
export const SCHEDULED_WORK_KEYS = [
  'chat_timeouts',
  'link_titles',
  'meeting_date_reminders',
  'chat_reminders',
  'chat_scheduled_messages',
  'google_calendar',
  'google_drive_folders',
  'google_drive_access',
  'google_drive_links',
  'corpus_index',
] as const;

export type ScheduledWorkKey = (typeof SCHEDULED_WORK_KEYS)[number];

/** The inputs some jobs' reads take besides the time. */
export interface ScheduledWorkQuery {
  now: Date;
  linkTitleSince: Date;
  linkTitleRetryBefore: Date;
  googleCalendarStatesBefore: Date;
  corpusFingerprint: string;
}

export interface IScheduledWorkRepository {
  /** The jobs that have anything due, in one read. */
  findDue(query: ScheduledWorkQuery): Promise<Set<ScheduledWorkKey>>;
}
