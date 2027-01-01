import { Inject, Injectable, Logger } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient, TablesInsert } from '../database.types';
// Aliased: the private method below wraps this one to swallow errors, and the
// alias keeps which of the two is which readable at the call site.
import {
  type PageReader,
  type PagedQueryResult,
  fetchAllPages as fetchAllPagesOrThrow,
} from '../supabase.utils';
import { reportCaughtFailure } from '../../observability/report-caught-failure';
import { TaskStatus } from '#domain/entities';
import {
  dispatchSweepId,
  type DispatchEntityType,
  type DispatchThreshold,
} from '#domain/entities';
import { PG_UNIQUE_VIOLATION } from '#domain/constants/postgres-error-codes';
import { SupabaseQueryError } from '../supabase-query-error';
import { chunkIds } from '#domain/utils/chunk-ids';
import {
  eventRequiresAnyone,
  isBetaOffModule,
  isModuleEnabled,
  type EventAttendanceStatus,
} from '@repo/validation';
import type { Task, TaskSeries } from '#domain/entities';
import type {
  IScheduledJobsRepository,
  MaterializeTaskSeriesCopyInput,
  SilentLiveRecordingRow,
  StalePaletteRow,
  SweepEventRow,
  SweepFindTimeRow,
  SweepPollRow,
  SweepRushFollowUpRow,
  SweepRushOwnedRow,
  SweepTaskRow,
  SweepUpcomingEventRow,
} from '#domain/repositories/scheduled-jobs.repository.interface';

/**
 * PostgREST caps responses at `max_rows` (1000 — `supabase/config.toml`) and
 * signals truncation with a plain 200 and a null error, so an unpaged sweep
 * query would drop rows silently and permanently. Page through instead, via
 * the shared `fetchAllPages` in `infrastructure/supabase/supabase.utils.ts`.
 *
 * This is a request size, not an assumption about the server's cap. An earlier
 * version of this comment argued the value had to sit **below** `max_rows`
 * because "a short page unambiguously means the rows ran out" — that rule was
 * the bug (#1628), not the safeguard. The shared helper never takes a short
 * page for the end (it stops on an empty page, or on a counted first page
 * that holds every row, #5756) and advances by the rows actually returned, so a cap at or
 * below this value now costs extra round-trips rather than dropped rows, and
 * the headroom is no longer load-bearing.
 */
const SWEEP_PAGE_SIZE = 500;

/** The sweep a candidate read belongs to; the suffix of its report site. */
type SweepName =
  | 'auto-absent'
  | 'event-reminder'
  | 'task'
  | 'poll-expiry'
  | 'find-time'
  | 'palette'
  | 'rush-follow-up'
  | 'rush-stale';

interface EventCandidateRow {
  id: string;
  chapter_id: string;
  end_time: string;
  is_mandatory: boolean;
  required_role_ids: string[] | null;
  required_user_ids?: string[];
  others_invited: boolean | null;
  no_base_role?: EventAttendanceStatus | null;
  base_role_ids?: string[] | null;
  chapters: { enabled_modules: Record<string, boolean> | null } | null;
}

interface FindTimeCandidateRow {
  id: string;
  payload: unknown;
  chat_channels:
    | (SweepFindTimeRow['channel'] & { chapter_id: string })
    | (SweepFindTimeRow['channel'] & { chapter_id: string })[]
    | null;
}

interface PollCandidateRow {
  id: string;
  channel_id: string;
  /** `metadata->>expires_at`, aliased: the sweep reads nothing else of it. */
  expires_at: string | null;
  chat_channels: { chapter_id: string } | { chapter_id: string }[] | null;
}

/**
 * The PostgREST filter matching a palette the running engine did not write:
 * no stamp (every row from before `20260923170000`), or an older one. Shared by
 * the read and the guarded write, so "stale" means one thing in both.
 */
function stalePaletteFilter(engineVersion: number): string {
  // An integer by construction (`CHAPTER_PALETTE_ENGINE_VERSION`); asserted
  // anyway, because it is interpolated into a filter string.
  if (!Number.isInteger(engineVersion)) {
    throw new Error(`engine version must be an integer, got ${engineVersion}`);
  }
  return `theme_palette_engine_version.is.null,theme_palette_engine_version.lt.${engineVersion}`;
}

/**
 * The filter that keeps a sweep to chapters with `key` on: a chapter that
 * turned the module off gets none of its reminders and none of its work.
 * `isModuleEnabled`'s
 * rule, for a query: on unless the chapter says `false`, and a beta-off module
 * is off everywhere. Goes with `chapters!inner()` in the select, a join that
 * adds nothing to the row. In the query rather than after it, so a chapter
 * that is off can't fill a capped read (the repeating tasks').
 */
function moduleOn(key: string): string {
  if (isBetaOffModule(key)) return 'id.is.null';
  const flag = `enabled_modules->>${key}`;
  return `${flag}.is.null,${flag}.neq.false`;
}
const IN_CHAPTER = { referencedTable: 'chapters' };

/**
 * Data access for the scheduled sweeps. Service-role scoped and cross-chapter;
 * why that is one port rather than variants on three chapter-scoped
 * repositories is on {@link IScheduledJobsRepository}.
 */
@Injectable()
export class SupabaseScheduledJobsRepository implements IScheduledJobsRepository {
  private readonly logger = new Logger(SupabaseScheduledJobsRepository.name);

  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: FrappSupabaseClient,
  ) {}

  /**
   * Events whose check-in grace period has closed and that could require
   * attendance: mandatory, or role-targeted.
   *
   * Bounded on both sides. `endedBefore` is the grace cutoff; `endedAfter`
   * caps how far back a sweep reaches so a restarted worker does not re-walk
   * the chapter's entire event history every hour.
   *
   * Role targeting is filtered here rather than in the query: an event whose
   * `required_role_ids` is `[]` is stored as a non-null empty array, which
   * `not.is.null` would match even though `markAutoAbsent` treats it as
   * untargeted and returns immediately.
   *
   * A chapter with Events off is read too, and marked `events_off`: nobody
   * could check in, so the sweep closes its events without marking anyone.
   */
  async findEventsPendingAutoAbsent(
    endedAfter: Date,
    endedBefore: Date,
  ): Promise<SweepEventRow[]> {
    const rows = await this.fetchAllPages<EventCandidateRow>(
      'auto-absent',
      'auto-absent sweep: event lookup failed',
      (from, to, withCount) =>
        this.supabase
          .from('events')
          .select(
            'id, chapter_id, end_time, is_mandatory, required_role_ids, required_user_ids, others_invited, no_base_role, base_role_ids, chapters!inner(enabled_modules)',
            withCount ? { count: 'exact' } : undefined,
          )
          .gte('end_time', endedAfter.toISOString())
          .lte('end_time', endedBefore.toISOString())
          .or(
            'is_mandatory.eq.true,required_role_ids.not.is.null,required_user_ids.neq.{},no_base_role.eq.required',
          )
          // Nobody is held to an event that takes no attendance: one on the
          // calendar only, or one whose time isn't set (#6098).
          .eq('calendar_only', false)
          .neq('timing', 'time_tbd')
          // `id` breaks ties. Offset paging over a non-unique sort key has no
          // guaranteed total order between statements, so events sharing an
          // `end_time` across a page boundary could be returned twice or —
          // worse — skipped entirely.
          .order('end_time', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to) as unknown as PromiseLike<
          PagedQueryResult<EventCandidateRow>
        >,
    );

    return rows
      .filter(eventRequiresAnyone)
      .map(({ id, chapter_id, end_time, chapters }) => ({
        id,
        chapter_id,
        end_time,
        events_off: !isModuleEnabled(chapters?.enabled_modules, 'events'),
      }));
  }

  /**
   * Events starting inside `(startAfter, startOnOrBefore]` that could require
   * attendance: mandatory, or role-targeted.
   *
   * The lower bound is **exclusive and is `now`** at every call site, which is
   * what stops a reminder going out about an event that has already begun. A
   * reminder is only ever early, never late.
   *
   * Role targeting is filtered in code rather than in the query for the same
   * reason `findEventsPendingAutoAbsent` does it: a cleared
   * `required_role_ids` is stored as a non-null empty array, which
   * `not.is.null` matches even though nothing is actually targeted.
   */
  async findEventsStartingBetween(
    startAfter: Date,
    startOnOrBefore: Date,
  ): Promise<SweepUpcomingEventRow[]> {
    const rows = await this.fetchAllPages<SweepUpcomingEventRow>(
      'event-reminder',
      'event-reminder sweep: event lookup failed',
      (from, to, withCount) =>
        this.supabase
          .from('events')
          .select(
            'id, chapter_id, name, start_time, location, is_mandatory, required_role_ids, optional_role_ids, excluded_role_ids, required_user_ids, optional_user_ids, excluded_user_ids, others_invited, no_base_role, base_role_ids, unheld_role_ids, chapters!inner()',
            withCount ? { count: 'exact' } : undefined,
          )
          .or(moduleOn('events'), IN_CHAPTER)
          .gt('start_time', startAfter.toISOString())
          .lte('start_time', startOnOrBefore.toISOString())
          .or(
            'is_mandatory.eq.true,required_role_ids.not.is.null,required_user_ids.neq.{},no_base_role.eq.required',
          )
          // "Starts in 30 minutes" only means something with a real start
          // time: a dated event's start is a midnight bound (#6098).
          .eq('timing', 'timed')
          .eq('calendar_only', false)
          // `id` breaks ties, for the same reason as the auto-absent sweep:
          // offset paging over a non-unique sort key has no guaranteed total
          // order between statements, so events sharing a `start_time` across
          // a page boundary could be returned twice or skipped entirely.
          .order('start_time', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
    );

    return rows.filter(eventRequiresAnyone);
  }

  async findEventStartTime(
    chapterId: string,
    eventId: string,
  ): Promise<string | null> {
    const { data, error } = await this.supabase
      .from('events')
      .select('start_time')
      .eq('id', eventId)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data?.start_time ?? null;
  }

  async findRushFollowUpsDueBetween(
    dueOnOrAfter: string,
    dueOnOrBefore: string,
  ): Promise<SweepRushFollowUpRow[]> {
    const rows = await this.fetchAllPages<
      Omit<SweepRushFollowUpRow, 'follow_up_on' | 'follow_up_user_id'> & {
        follow_up_on: string | null;
        follow_up_user_id: string | null;
      }
    >(
      'rush-follow-up',
      'rush follow-up sweep: lookup failed',
      (from, to, withCount) =>
        this.supabase
          .from('rush_candidates')
          .select(
            'id, chapter_id, display_name, follow_up_on, follow_up_note, follow_up_user_id, chapters!inner()',
            withCount ? { count: 'exact' } : undefined,
          )
          .or(moduleOn('rush'), IN_CHAPTER)
          .is('closed_reason', null)
          // Joining closes the work (#5973, `isRushWorkOpen`).
          .neq('bid_state', 'accepted')
          .not('follow_up_user_id', 'is', null)
          .gte('follow_up_on', dueOnOrAfter)
          .lte('follow_up_on', dueOnOrBefore)
          .order('id', { ascending: true })
          .range(from, to),
    );
    return rows.flatMap((row) =>
      row.follow_up_on && row.follow_up_user_id
        ? [
            {
              ...row,
              follow_up_on: row.follow_up_on,
              follow_up_user_id: row.follow_up_user_id,
            },
          ]
        : [],
    );
  }

  async findOwnedOpenRushCandidates(): Promise<SweepRushOwnedRow[]> {
    const rows = await this.fetchAllPages<
      Omit<SweepRushOwnedRow, 'owner_id'> & { owner_id: string | null }
    >('rush-stale', 'rush stale sweep: lookup failed', (from, to, withCount) =>
      this.supabase
        .from('rush_candidates')
        .select(
          'id, chapter_id, display_name, owner_id, closed_reason, bid_state, last_contact_on, created_at, chapters!inner()',
          withCount ? { count: 'exact' } : undefined,
        )
        .or(moduleOn('rush'), IN_CHAPTER)
        .is('closed_reason', null)
        .neq('bid_state', 'accepted')
        .not('owner_id', 'is', null)
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.flatMap((row) =>
      row.owner_id ? [{ ...row, owner_id: row.owner_id }] : [],
    );
  }

  async findRushStaleDays(
    chapterIds: readonly string[],
  ): Promise<Map<string, number>> {
    const staleDays = new Map<string, number>();
    // Chunked: a sweep's chapters come from a cross-chapter read, so the
    // list grows with the product, and one long `in (...)` is a 414.
    for (const chunk of chunkIds([...new Set(chapterIds)])) {
      const { data, error } = await this.supabase
        .from('rush_settings')
        .select('chapter_id, stale_days')
        .in('chapter_id', chunk);
      if (error) throw new SupabaseQueryError(error);
      for (const row of data ?? []) {
        staleDays.set(row.chapter_id, row.stale_days);
      }
    }
    return staleDays;
  }

  async findDueTaskSeries(now: Date, limit: number): Promise<TaskSeries[]> {
    // Bounded, not paged: the sweep runs every five minutes, so a backlog
    // larger than one run's share is taken up by the next run.
    const { data, error } = await this.supabase
      .from('task_series')
      .select('*, chapters!inner()')
      .or(moduleOn('tasks'), IN_CHAPTER)
      .is('ended_at', null)
      .lte('latest_due_at', now.toISOString())
      .order('latest_due_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(limit);
    if (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'scheduled-sweep-candidate-read:task-series',
        message: 'task series sweep: lookup failed',
        error: new SupabaseQueryError(error),
      });
      return [];
    }
    return data ?? [];
  }

  async materializeTaskSeriesCopy(
    input: MaterializeTaskSeriesCopyInput,
  ): Promise<Task | null> {
    const { data, error } = await this.supabase.rpc(
      'materialize_task_series_copy',
      {
        p_series_id: input.seriesId,
        p_expected_next: input.expectedNext,
        p_expected_latest_due_at: input.expectedLatestDueAt,
        p_occurrence_date: input.occurrenceDate,
        p_due_at: input.dueAt,
        p_latest_due_at: input.latestDueAt,
        p_next_due_date: input.nextDueDate,
        p_end: input.end,
      },
    );
    if (error) throw new SupabaseQueryError(error);
    return (data ?? [])[0] ?? null;
  }

  async endTaskSeries(
    seriesId: string,
    expectedNext: string,
  ): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('task_series')
      .update({ ended_at: new Date().toISOString() })
      .eq('id', seriesId)
      .eq('next_due_date', expectedNext)
      .is('ended_at', null)
      .select('id')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data !== null;
  }

  async findIncompleteTimedTasksDueBetween(
    dueFrom: Date,
    dueTo: Date,
  ): Promise<SweepTaskRow[]> {
    const rows = await this.fetchAllPages<UndatedSweepTaskRow>(
      'task',
      'timed task sweep: lookup failed',
      (from, to, withCount) =>
        this.supabase
          .from('tasks')
          .select(
            'id, chapter_id, assignee_id, created_by, title, due_date, due_at, followed_by, group_id, chapters!inner()',
            withCount ? { count: 'exact' } : undefined,
          )
          .or(moduleOn('tasks'), IN_CHAPTER)
          .in('status', [
            TaskStatus.TODO,
            TaskStatus.IN_PROGRESS,
            TaskStatus.OVERDUE,
          ])
          .gte('due_at', dueFrom.toISOString())
          .lte('due_at', dueTo.toISOString())
          .order('id', { ascending: true })
          .range(from, to),
    );
    return datedSweepRows(rows);
  }

  /** Not-yet-completed tasks with a `due_date` inside the window. */
  async findIncompleteTasksDueBetween(
    dueOnOrAfter: string,
    dueOnOrBefore: string,
  ): Promise<SweepTaskRow[]> {
    const rows = await this.fetchAllPages<UndatedSweepTaskRow>(
      'task',
      'task sweep: lookup failed',
      (from, to, withCount) =>
        this.supabase
          .from('tasks')
          .select(
            'id, chapter_id, assignee_id, created_by, title, due_date, followed_by, group_id, chapters!inner()',
            withCount ? { count: 'exact' } : undefined,
          )
          .or(moduleOn('tasks'), IN_CHAPTER)
          .in('status', [
            TaskStatus.TODO,
            TaskStatus.IN_PROGRESS,
            TaskStatus.OVERDUE,
          ])
          .gte('due_date', dueOnOrAfter)
          .lte('due_date', dueOnOrBefore)
          // A task with a time is reminded by the five-minute sweep instead
          // (#4003).
          .is('due_at', null)
          .order('id', { ascending: true })
          .range(from, to),
    );
    return datedSweepRows(rows);
  }

  /**
   * Open (not manually closed), not-yet-notified polls whose `expires_at`
   * falls inside the window. `expires_at` lives in `metadata`
   * (there is no dedicated column — see `idx_chat_messages_poll_expires_at`,
   * added by `20260902010000_poll_expiry_dispatch.sql` for this query), and
   * `chapter_id` isn't on `chat_messages` at all — both are read through the
   * same FK-named `chat_channels` embed `findPollsByChapter` filters through,
   * mirrored here as a lookup rather than a filter since the sweep runs
   * across every chapter at once.
   */
  async findExpiredPollsPendingNotice(
    expiredAfter: Date,
    expiredBefore: Date,
  ): Promise<SweepPollRow[]> {
    const rows = await this.fetchAllPages<PollCandidateRow>(
      'poll-expiry',
      'poll-expiry sweep: lookup failed',
      (from, to, withCount) =>
        // Cast at the query boundary: the generated `Database` type has no
        // `Relationships` metadata for `chat_messages` (it's a hand-written
        // `TableDefinition` shim, not full `supabase gen types` output), so
        // supabase-js can't confirm the `chat_channels` embed and infers it
        // as a `SelectQueryError` instead of the real shape. Same fix
        // `supabase-search.repository.ts` and `supabase-member.repository.ts` use for
        // the same embed-inference gap.
        this.supabase
          .from('chat_messages')
          .select(
            'id, channel_id, expires_at:metadata->>expires_at, chat_channels!chat_messages_channel_id_fkey!inner(chapter_id)',
            withCount ? { count: 'exact' } : undefined,
          )
          .eq('type', 'POLL')
          // The notice goes out under the channel's chapter, and a conversation
          // between two people at different chapters has none.
          .not('chat_channels.chapter_id', 'is', null)
          .eq('is_deleted', false)
          .is('metadata->>closed_at', null)
          .gte('metadata->>expires_at', expiredAfter.toISOString())
          .lte('metadata->>expires_at', expiredBefore.toISOString())
          .order('id', { ascending: true })
          .range(from, to) as unknown as PromiseLike<
          PagedQueryResult<PollCandidateRow>
        >,
    );

    return rows
      .map((row): SweepPollRow | null => {
        const chapter = Array.isArray(row.chat_channels)
          ? row.chat_channels[0]
          : row.chat_channels;
        const expiresAt = row.expires_at;
        if (!chapter || !expiresAt) {
          // Unlike a query error (handled, and retried, by `fetchAllPages`),
          // a row that fails this shape check is dropped for good — it will
          // never satisfy the check on a later tick either. Log it so a
          // malformed POLL row doesn't silently and permanently stop getting
          // its expiry notice with nothing pointing at why.
          this.logger.warn(
            `poll-expiry sweep: dropping malformed POLL row ${row.id} (missing chapter or expires_at)`,
          );
          return null;
        }
        return {
          id: row.id,
          chapter_id: chapter.chapter_id,
          channel_id: row.channel_id,
          expires_at: expiresAt,
        };
      })
      .filter((row): row is SweepPollRow => row !== null);
  }

  /**
   * The same embed as the poll read above, and its cast for the same reason.
   * `idx_chat_messages_unended_find_time` holds exactly these rows, so its
   * predicate and these filters change together.
   */
  async findUnendedFindTimes(): Promise<SweepFindTimeRow[]> {
    const rows = await this.fetchAllPages<FindTimeCandidateRow>(
      'find-time',
      'find-time sweep: lookup failed',
      (from, to, withCount) =>
        this.supabase
          .from('chat_messages')
          .select(
            'id, payload, chat_channels!chat_messages_channel_id_fkey!inner(id, chapter_id, type, member_ids, who_can_see, who_can_post, archived_at, is_audit_log)',
            withCount ? { count: 'exact' } : undefined,
          )
          .eq('kind', 'find_time')
          .eq('is_deleted', false)
          .not('payload->on_end', 'is', null)
          .is('payload->ended_at', null)
          .is('payload->event_id', null)
          .order('id', { ascending: true })
          .range(from, to) as unknown as PromiseLike<
          PagedQueryResult<FindTimeCandidateRow>
        >,
    );
    return rows.flatMap(({ id, payload, chat_channels }) => {
      const found = Array.isArray(chat_channels)
        ? chat_channels[0]
        : chat_channels;
      if (!found) return [];
      const { chapter_id, ...channel } = found;
      return [{ id, chapter_id, channel, payload }];
    });
  }

  /**
   * Every chapter whose palette the running engine did not write (#1165).
   *
   * Right after `20260923170000` that is every chapter: the column starts NULL,
   * which is the point, because staleness is judged by which engine wrote the
   * row and never by which keys it holds. A row written between #1147 and #2541
   * holds every key and still paints a sub-3:1 fill.
   *
   * Read in full before any write, so the sweep's own writes (which drop rows
   * out of this filter) cannot shift the offset window under a later page. A
   * row another replica stamps mid-read can still shift it, which costs at
   * most a skipped row until the next tick.
   *
   * Returns `[]` on a read failure, like every sweep query here.
   */
  async findChaptersWithStalePalette(
    engineVersion: number,
  ): Promise<StalePaletteRow[]> {
    return this.fetchAllPages<StalePaletteRow>(
      'palette',
      'palette sweep: chapter lookup failed',
      (from, to, withCount) =>
        this.supabase
          .from('chapters')
          // Every kind (#5933): a council's shell reads its palette too.
          .select(
            'id, seed:branding->colors->>accent',
            withCount ? { count: 'exact' } : undefined,
          )
          .or(stalePaletteFilter(engineVersion))
          // Not a synthetic chapter (#7640), which no one sees.
          .eq('synthetic', false)
          .order('id', { ascending: true })
          .range(from, to),
    );
  }

  /**
   * Write a recomputed palette and its stamp, compare-and-set: only if the row
   * is still stale **and** its seed is still the one the palette was derived
   * from. Returns whether the row was written.
   *
   * `false` is a lost race, not a failure. Either another writer stamped it
   * first (an officer's save, or another replica's sweep), or the accent moved
   * after the read. The second guard is the one that matters: an officer who
   * changed crimson to navy between this sweep's read and its write would
   * otherwise get crimson back, stamped current, so no later tick would ever
   * notice. The same guard catches a write from an API instance that
   * predates the stamp column, as during the deploy that first ships it, when
   * that write lands between this sweep's read and its own: it changes the
   * seed without touching the stamp. One that lands after this write is not
   * caught anywhere. The row keeps that instance's palette under a current
   * stamp until the next accent save, so `frapp-internal/database-changes/index.mdx` (#1165)
   * re-queues every row once after that deploy (and after a re-land). Later engine bumps
   * have no such gap: an older instance stamps its own, lower version, and
   * the sweep picks the row up again.
   *
   * Throws on a database error; the caller logs it per row.
   */
  async writeRecomputedPalette(
    row: StalePaletteRow,
    columns: {
      theme_palette: Record<string, string>;
      theme_palette_engine_version: number;
    },
  ): Promise<boolean> {
    const update = this.supabase
      .from('chapters')
      .update(columns)
      .eq('id', row.id)
      .or(stalePaletteFilter(columns.theme_palette_engine_version));
    const guarded =
      row.seed === null
        ? update.is('branding->colors->>accent', null)
        : update.eq('branding->colors->>accent', row.seed);
    const { data, error } = await guarded.select('id');
    // Thrown, not swallowed: the sweep's handler logs the cause, and a
    // `SupabaseQueryError` carries its `code` into that line.
    if (error) throw new SupabaseQueryError(error);
    return (data?.length ?? 0) > 0;
  }

  async findSilentLiveRecordings(
    seenBefore: string,
    seenAfter: string,
    limit: number,
  ): Promise<SilentLiveRecordingRow[]> {
    const { data: rows, error } = await this.supabase
      .from('meeting_live_recordings')
      .select('meeting_id, chapter_id, user_id, seen_at')
      .lt('seen_at', seenBefore)
      .gt('seen_at', seenAfter)
      .eq('watched', true)
      .is('told_paused_at', null)
      .order('seen_at', { ascending: true })
      .limit(limit);
    if (error) throw new SupabaseQueryError(error);
    if (!rows || rows.length === 0) return [];
    const { data: meetings, error: meetingError } = await this.supabase
      .from('meetings')
      .select('id, event_id, event_name, status')
      .in(
        'id',
        rows.map((row) => row.meeting_id),
      );
    if (meetingError) throw new SupabaseQueryError(meetingError);
    // Posted minutes take no recording: a row left on them is nobody's news.
    const drafts = new Map(
      (meetings ?? [])
        .filter((meeting) => meeting.status === 'draft')
        .map((meeting) => [meeting.id, meeting]),
    );
    return rows.flatMap((row) => {
      const meeting = drafts.get(row.meeting_id);
      return meeting
        ? [
            {
              ...row,
              event_id: meeting.event_id,
              event_name: meeting.event_name,
            },
          ]
        : [];
    });
  }

  async claimSilentLiveRecording(
    row: Pick<SilentLiveRecordingRow, 'meeting_id' | 'user_id' | 'seen_at'>,
    now: string,
  ): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('meeting_live_recordings')
      .update({ told_paused_at: now })
      .eq('meeting_id', row.meeting_id)
      .eq('user_id', row.user_id)
      .eq('seen_at', row.seen_at)
      .is('told_paused_at', null)
      .select('meeting_id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }

  /**
   * Claim the right to send one reminder.
   *
   * Returns `true` only for the caller that inserted the row. A unique
   * violation means a previous sweep — or a concurrent replica — already owns
   * this (entity, threshold, due date), so the caller must not send. Any other
   * error is logged and treated as "not claimed": a reminder is skipped rather
   * than risking a duplicate on a write whose outcome is unknown.
   *
   * `dueDate` is part of the key so rescheduling an entity re-arms its
   * reminders instead of inheriting a stale claim.
   */
  async claimDispatch(
    chapterId: string,
    entityType: DispatchEntityType,
    entityId: string,
    threshold: DispatchThreshold,
    dueDate: string,
  ): Promise<boolean> {
    const row: TablesInsert<'scheduled_notification_dispatches'> = {
      chapter_id: chapterId,
      entity_type: entityType,
      entity_id: entityId,
      threshold,
      due_date: dueDate,
    };
    // `on conflict do nothing`: a sweep re-offers every candidate still in
    // its window each tick, so most claims lose to an earlier sweep. As a
    // plain insert each loss was a unique-violation ERROR in the Postgres log
    // (about 330 a day on staging, 2026-11-19), which buried real errors.
    // The returned row tells the winner apart: a lost claim returns none.
    const { data, error } = await this.supabase
      .from('scheduled_notification_dispatches')
      .upsert(row, {
        onConflict: 'entity_type,entity_id,threshold,due_date',
        ignoreDuplicates: true,
      })
      .select('entity_id');

    if (!error) return (data ?? []).length > 0;
    // Still a losing claim if it ever surfaces as a violation.
    if (error.code === PG_UNIQUE_VIOLATION) return false;

    reportCaughtFailure(this.logger, {
      level: 'error',
      site: `scheduled-dispatch-claim-failed:${dispatchSweepId(entityType, threshold)}`,
      message: `dispatch claim failed for ${entityType} ${entityId} (${threshold})`,
      error,
    });
    return false;
  }

  /**
   * Release a claim whose send did not happen, so the next sweep retries.
   *
   * Claims are taken *before* sending, which is what stops two replicas from
   * double-notifying. The cost is that a send failing after the claim would
   * suppress that reminder forever, so the caller compensates by releasing.
   * A failed release is not fatal — it degrades to the previous at-most-once
   * behavior for that one reminder.
   *
   * `chapterId` is taken from the same sweep row that claimed the dispatch, not
   * from ambient request context. The unique key on this table is the entity
   * tuple (entity ids are globally unique UUIDs), but the delete still binds
   * `chapter_id` so a compensating release cannot drop another chapter's claim.
   */
  async releaseDispatch(
    chapterId: string,
    entityType: DispatchEntityType,
    entityId: string,
    threshold: DispatchThreshold,
    dueDate: string,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('scheduled_notification_dispatches')
      .delete()
      .eq('chapter_id', chapterId)
      .eq('entity_type', entityType)
      .eq('entity_id', entityId)
      .eq('threshold', threshold)
      .eq('due_date', dueDate);

    if (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: `scheduled-dispatch-release-failed:${dispatchSweepId(entityType, threshold)}`,
        message: `dispatch release failed for ${entityType} ${entityId} (${threshold}) — this reminder will not be retried`,
        error,
      });
    }
  }

  /**
   * Read every page of a sweep query. Returns `[]` on error: a sweep that
   * cannot read its candidates must not send a partial batch, and the next
   * tick retries.
   *
   * The paging itself is the shared `fetchAllPages`, which throws. Swallowing
   * that throw here is what keeps this repository's contract — the rows read
   * before the failure are discarded with them, exactly as when this loop was
   * hand-rolled.
   *
   * The failure reports under `sweep`, so each sweep's outage is its own
   * Sentry issue rather than one issue for all six.
   */
  private async fetchAllPages<T>(
    sweep: SweepName,
    errorMessage: string,
    page: PageReader<T>,
  ): Promise<T[]> {
    try {
      return await fetchAllPagesOrThrow<T>(page, { pageSize: SWEEP_PAGE_SIZE });
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: `scheduled-sweep-candidate-read:${sweep}`,
        message: errorMessage,
        error,
      });
      return [];
    }
  }
}

/** A sweep row as the column types it (#5761: `due_date` may be null). */
type UndatedSweepTaskRow = Omit<SweepTaskRow, 'due_date'> & {
  due_date: string | null;
};

/**
 * The rows with a due date. A sweep filters on a window of due days or due
 * times, so none should be undated; this keeps the type honest if one were.
 */
function datedSweepRows(rows: UndatedSweepTaskRow[]): SweepTaskRow[] {
  return rows.flatMap(({ due_date, ...row }) =>
    due_date === null ? [] : [{ ...row, due_date }],
  );
}
