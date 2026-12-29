import { Inject, Injectable } from '@nestjs/common';
import { isBetweenChapters, preferredEmail } from '@repo/validation';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import {
  fetchCountedPages,
  toOneEmbed,
  type PagedQueryResult,
} from '../supabase.utils';
import { SupabaseQueryError } from '../supabase-query-error';
import type {
  ISearchRepository,
  SearchChannelAccessRow,
  SearchMemberHit,
  SearchMessageFilters,
} from '#domain/repositories/search.repository.interface';
import type { BackworkResource } from '#domain/entities/backwork.entity';
import type { Event } from '#domain/entities/event.entity';
import type { ChatMessage } from '#domain/entities/chat.entity';

type QueryResult<T> = PagedQueryResult<T>;

/**
 * Guards the pushed-down channel-id filter. `chat_channels.id` is a `uuid`
 * column, and PostgREST answers a malformed comparison with `22P02` rather than
 * an empty set — so an unvalidated push-down would turn a garbage `channelId`
 * into a 500 instead of the "no matches" the API contract promises.
 */
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `query` without its lone dashes. `websearch_to_tsquery`, which every source
 * here parses its text with, reads "Rush - Round 1" as rush and not round, so
 * the event's own name would list every other Rush event. A dash against a
 * word ("rush -round") still leaves that word out.
 */
function withoutLoneDashes(query: string): string {
  return query.replace(/(^|[\s()&|!])-+(?=\s|$)/g, '$1');
}

/**
 * Explicit column lists for the two sources that used to `select('*')`.
 *
 * They are explicit for one reason: `*` would also ship the generated
 * `search_vector` back — the whole tsvector payload, per row, on the one read
 * whose result set these tables grow. Same reason `searchMessages` enumerates
 * rather than globbing.
 *
 * THE TRADE, AND THE GUARD. An explicit list stops tracking the table the
 * moment someone adds a column: the new field silently vanishes from search
 * results while every type still says it is there, because the rows are cast to
 * the entity type rather than inferred. That is not hypothetical — writing this
 * change dropped `check_in_zone` / `check_in_zone_name` from event results,
 * which `apps/web/components/events/event-editor-dialog.tsx` reads to populate
 * the geofence editor.
 *
 * So these lists are exported and `scripts/pglite/landmarks.mjs` asserts
 * each one equals its table's real columns minus the tsvector. Add a column to
 * `events` or `backwork_resources` and that gate fails until it is added here
 * too. Keep them exported, and keep them as plain string literals — the gate
 * parses this file.
 */
export const BACKWORK_SEARCH_COLUMNS =
  'id, chapter_id, department_id, course_number, professor_id, uploader_id, title, year, semester, assignment_type, assignment_number, document_variant, storage_path, file_hash, is_redacted, tags, created_at, draft_fields, ai_fill_started_at';

export const EVENT_SEARCH_COLUMNS =
  'id, chapter_id, name, description, location, start_time, end_time, timing, start_date, end_date, is_tentative, calendar_only, point_value, is_mandatory, recurrence_rule, parent_event_id, required_role_ids, optional_role_ids, excluded_role_ids, required_user_ids, optional_user_ids, excluded_user_ids, others_invited, no_base_role, base_role_ids, unheld_role_ids, attendance_picks, notes, created_at, check_in_zone, check_in_zone_name, check_in_opens_minutes, created_by, event_type_id, agenda, agenda_revision, attachments, client_message_id, shows_in_channel_id';

/**
 * Not `*`: `content_search` is the STORED tsvector `searchMessages` matches on,
 * and PostgREST's `*` would ship the whole index payload back for every hit —
 * on the one read whose result set the archive import grows most.
 */
const MESSAGE_SEARCH_COLUMNS =
  'id, channel_id, sender_id, from_chapter_id, author_name, author_avatar_path, author_external_id, content, type, kind, payload, client_message_id, reply_to_id, thread_root_id, metadata, mentions, forwarded_from, is_pinned, pinned_at, pinned_by, flag, flagged_by, flagged_at, edited_at, is_deleted, created_at';

/**
 * The order both message-search functions return, `created_at desc, id desc`,
 * applied again to their rows here. Timestamps compare as instants first, since
 * the offset PostgREST writes need not match from row to row. Then the
 * strings break ties: `Date` stops at milliseconds, and the column keeps
 * microseconds.
 */
function newestFirst(a: ChatMessage, b: ChatMessage): number {
  const byInstant = Date.parse(b.created_at) - Date.parse(a.created_at);
  if (byInstant !== 0) return byInstant;
  if (a.created_at !== b.created_at)
    return a.created_at < b.created_at ? 1 : -1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? 1 : -1;
}

/** The columns a member hit embeds from `users`. */
type SearchedUser = {
  id: string;
  display_name: string;
  email: string;
  contact_email: string | null;
  contact_emails: string[] | null;
};

@Injectable()
export class SupabaseSearchRepository implements ISearchRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  /**
   * Backwork search through `search_backwork_resources`
   * (20261106190000_backwork_search_wider.sql, replaced by
   * 20261109230000_backwork_courses.sql): title, course, department, the
   * course's name and nicknames (#3848), professor and tags, ranked, with
   * trigram typo tolerance (#585). It joins the department, course and
   * professor at query time, which a generated column can't, so it is a
   * function rather than `.textSearch('search_vector')`.
   *
   * The explicit `select` keeps the generated tsvector out of the response,
   * as for every other source.
   */
  async searchBackwork(
    chapterId: string,
    query: string,
    limit: number,
  ): Promise<BackworkResource[]> {
    const { data, error } = (await this.supabase
      .rpc('search_backwork_resources', {
        p_chapter_id: chapterId,
        p_query: withoutLoneDashes(query),
        p_limit: limit,
      })
      .select(BACKWORK_SEARCH_COLUMNS)) as QueryResult<BackworkResource>;
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  /**
   * Event search through `search_events`
   * (20261225015515_search_names_as_typed.sql, #9019): events whose name has a
   * word starting with each word typed, or whose name or description matches
   * the full-text query. Name matches come first, then what is still ahead.
   * `offset` skips that many, for a caller reading on past hidden events.
   */
  async searchEvents(
    chapterId: string,
    query: string,
    limit: number,
    offset = 0,
  ): Promise<Event[]> {
    const { data, error } = (await this.supabase
      .rpc('search_events', {
        p_chapter_id: chapterId,
        p_query: withoutLoneDashes(query),
        p_limit: limit,
        p_offset: offset,
      })
      .select(EVENT_SEARCH_COLUMNS)) as QueryResult<Event>;
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  /**
   * Member search through `search_members` (same migration, #9019): members
   * whose name has a word starting with each word typed, or matches the
   * full-text query. The match runs in SQL, so the roster is never read into
   * memory here (#1085).
   *
   * `users` is a global table, so the function's own `chapter_id` filter is
   * the only thing keeping this source chapter-local; `scripts/pglite/tiers/
   * event-and-member-search.mjs` holds that. The embed names
   * `members_user_id_fkey` because `members.chat_timeout_by` also reaches
   * `users` (#6079); a bare one is refused as ambiguous (#6121).
   *
   * `email` is selected because the result shape has always carried it. The
   * function never matches on it, so this can't become an address lookup.
   */
  async searchMembers(
    chapterId: string,
    query: string,
    limit: number,
  ): Promise<SearchMemberHit[]> {
    const { data, error } = (await this.supabase
      .rpc('search_members', {
        p_chapter_id: chapterId,
        p_query: withoutLoneDashes(query),
        p_limit: limit,
      })
      .select(
        'id, user_id, chapter_id, users!members_user_id_fkey!inner(id, display_name, email, contact_email, contact_emails)',
      )) as QueryResult<{
      id: string;
      user_id: string;
      chapter_id: string;
      // PostgREST returns a to-one embed as an object, but older/looser typings
      // and the mocked client in tests can hand back a single-element array.
      // Accept both rather than letting the shape decide whether search works.
      users: SearchedUser | SearchedUser[] | null;
    }>;
    if (error) throw new SupabaseQueryError(error);
    if (!data?.length) return [];

    return data.flatMap((row) => {
      const user = toOneEmbed(row.users);
      if (!user) return [];
      return [
        {
          id: row.id,
          user_id: row.user_id,
          chapter_id: row.chapter_id,
          display_name: user.display_name ?? '',
          email: preferredEmail(user),
        },
      ];
    });
  }

  /**
   * Full-text message search over the `content_search` generated tsvector
   * through its GIN index (20260823122000_chat_message_search_vector.sql). It
   * used to be `.ilike('content', '%q%')`, a leading-wildcard scan no index can
   * serve — so every chapter-wide search read the whole table. That was
   * survivable while `chat_messages` was small; a Discord archive import is
   * precisely what stops it being small.
   *
   * Stemming is a real behaviour change and an intended one: searching "attach"
   * now finds "attached". Substring matching within a word ("tach") is gone.
   * `pg_trgm` is installed now (20261106190000, for Backwork) and registered
   * in both PGlite harnesses, but chat has no trigram index: matching within
   * a word here is a separate decision with its own index cost.
   *
   * FILTERS WITHOUT TEXT (#3958, #3965). An empty `query` has no GIN match to
   * narrow by, and `channel_id IN (…) ORDER BY created_at DESC LIMIT n` cannot
   * walk the `(channel_id, created_at desc)` index in order across a list, so
   * that case goes to `search_chat_messages_filtered` instead
   * ({@link searchMessagesByFilter}), which takes each channel's newest
   * matches through an index and merges them.
   *
   * ONE CALL, NOTHING IN THE URL (#3604). With text, this is
   * `search_chat_messages_text` (20261207062626_chat_search_text_rpc.sql).
   * It used to be PostgREST GETs with the channels in `chunkIds` batches of
   * 100 (#3265: one `.in()` list of a Discord-imported chapter's hundreds of
   * channels overflowed the request line). Each batch still carried the query
   * text in its URL, so a long query 414'd into a 500, and each repeated the
   * same full-text match, because the GIN index on `content_search` has no
   * channel column. `rpc()` POSTs its arguments: one call, one match, however
   * many channels and however long the query. The function applies the same
   * filters, and parses the query as `websearch` / `english`. The
   * configuration must stay the one `content_search` was built with: a query
   * parsed under another finds less and raises nothing.
   *
   * It reads only the ids it is handed: `SearchService` has already passed
   * each through `canAccessChannel`. The rows are sorted again here by the
   * same key rather than trusting the order a set-returning function's rows
   * arrive in through PostgREST.
   */
  async searchMessages(
    channelIds: string[],
    query: string,
    limit: number,
    filters: SearchMessageFilters = {},
  ): Promise<ChatMessage[]> {
    return query
      ? this.callMessageSearch('search_chat_messages_text', channelIds, limit, {
          ...filters,
          query,
        })
      : this.searchMessagesByFilter(channelIds, limit, filters);
  }

  /**
   * A message search with a filter and no text ("everything Ryan posted this
   * week"; `SearchService` allows an empty query only beside a filter), through
   * `search_chat_messages_filtered`
   * (20261112131300_chat_search_filter_only.sql, #3965).
   *
   * The function asks each channel for its own newest `limit` matches, a
   * backward walk of a `(channel_id, created_at desc)` index that stops at the
   * limit, and keeps the newest `limit` of those. `poll` and `link` walk
   * partial indexes that hold only their rows, and `file` / `image` start from
   * the channel's attachment rows, so a rare trait does not read a whole
   * channel to find nothing. Measured at 1.2M messages across 300 channels:
   * spec/behavior/search.md § Message filters.
   *
   * The channel ids travel in the request body, not the URL, so this is one
   * call however many channels the caller reads, as for the text path. It
   * reads only the ids it is handed:
   * `SearchService` has already passed each through `canAccessChannel`.
   *
   * The rows are sorted again here, by the same key, rather than trusting the
   * order a set-returning function's rows arrive in through PostgREST.
   */
  private searchMessagesByFilter(
    channelIds: string[],
    limit: number,
    filters: SearchMessageFilters,
  ): Promise<ChatMessage[]> {
    return this.callMessageSearch(
      'search_chat_messages_filtered',
      channelIds,
      limit,
      filters,
    );
  }

  /**
   * One call to either message-search function: the same filters, marshalled
   * once, so a filter added to `SearchMessageFilters` reaches both or neither.
   * The text function also takes `p_query`.
   */
  private async callMessageSearch(
    fn: 'search_chat_messages_text' | 'search_chat_messages_filtered',
    channelIds: string[],
    limit: number,
    filters: SearchMessageFilters & { query?: string },
  ): Promise<ChatMessage[]> {
    if (!channelIds.length) return [];
    const args = {
      p_channel_ids: channelIds,
      p_sender_id: filters.fromUserId ?? null,
      p_after: filters.after ?? null,
      p_before: filters.before ?? null,
      p_has: [...(filters.has ?? [])],
      p_limit: limit,
    };
    const request =
      fn === 'search_chat_messages_text'
        ? this.supabase.rpc(fn, {
            ...args,
            p_query: withoutLoneDashes(filters.query ?? ''),
          })
        : this.supabase.rpc(fn, args);
    const { data, error } = (await request.select(
      MESSAGE_SEARCH_COLUMNS,
    )) as QueryResult<ChatMessage>;
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).slice().sort(newestFirst).slice(0, limit);
  }

  async findChannelsForAccess(
    chapterId: string,
    onlyChannelId?: string,
  ): Promise<SearchChannelAccessRow[]> {
    // Only push the id down when it could actually BE one. `chat_channels.id`
    // is a `uuid` column, so PostgREST rejects a malformed value with 22P02,
    // thrown as a `SupabaseQueryError` and so a 500 — which would make
    // `?channelId=general` an error instead of the empty result search's
    // caller documents and the spec promises. A non-uuid simply skips the
    // narrowing, and the caller's own intersection matches nothing and returns
    // empty. The filter is an optimisation; it must never be the thing that
    // decides whether the request succeeds.
    const narrowTo =
      onlyChannelId && UUID_PATTERN.test(onlyChannelId) ? onlyChannelId : null;
    // Paged, like the channel list (#6269): DMs and group DMs are channels, so
    // a chapter passes PostgREST's 1000-row cap sooner than its channel list
    // suggests, and an unpaged read left every channel past the cap out of
    // search with no error. `id` is unique, so the order is total.
    const channelQuery = (from: number, to: number, withCount: boolean) => {
      const query = this.supabase
        .from('chat_channels')
        .select(
          'id, type, member_ids, who_can_see',
          withCount ? { count: 'exact' } : undefined,
        )
        .eq('chapter_id', chapterId);
      return (narrowTo ? query.eq('id', narrowTo) : query)
        .order('id', { ascending: true })
        .range(from, to);
    };
    const { rows } = await fetchCountedPages(channelQuery, { pageSize: 1000 });
    return rows.filter(
      (channel): channel is SearchChannelAccessRow =>
        !isBetweenChapters(channel),
    );
  }
}
