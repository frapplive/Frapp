import { Inject, Injectable } from '@nestjs/common';
import { JOIN_REQUEST_NOTICE } from '@repo/validation';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type {
  FrappSupabaseClient,
  TablesInsert,
  TablesUpdate,
} from '../database.types';
import type {
  BetweenNoticeFilter,
  INotificationRepository,
} from '#domain/repositories/notification.repository.interface';
import type { Notification } from '#domain/entities/notification.entity';
import { SupabaseQueryError } from '../supabase-query-error';
import { readOnceShared } from '../request-reads';
import { sharedReadKeys } from '../shared-read-keys';
import { inTextList } from '../supabase.utils';
import {
  IN_FILTER_CHAR_BUDGET,
  chunkIds,
  inListCost,
} from '#domain/utils/chunk-ids';
import { clampListLimit } from '#domain/constants/list-query-limits';

function toNotificationInsert(
  data: TablesInsert<'notifications'>,
): TablesInsert<'notifications'> {
  return {
    chapter_id: data.chapter_id,
    user_id: data.user_id,
    title: data.title,
    body: data.body,
    data: data.data ?? {},
    ...(data.chat_message_id ? { chat_message_id: data.chat_message_id } : {}),
  };
}

@Injectable()
export class SupabaseNotificationRepository implements INotificationRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async create(
    data: TablesInsert<'notifications'>,
  ): Promise<Notification | null> {
    // `maybeSingle`: a chat row about a message deleted meanwhile is dropped
    // by a trigger, and the insert then returns no row rather than failing.
    const { data: created, error } = await this.supabase
      .from('notifications')
      .insert(toNotificationInsert(data))
      .select()
      .maybeSingle();

    if (error) throw new SupabaseQueryError(error);
    return created;
  }

  async createMany(
    data: TablesInsert<'notifications'>[],
  ): Promise<Notification[]> {
    // An empty insert is a no-op, not a query. PostgREST answers `insert([])`
    // with a 200 and no rows, so this only saves a round trip — but it also
    // keeps "the caller sent no recipients" from looking like a write in the
    // repository's call log, which is what the tenant-scope harness reads.
    if (data.length === 0) return [];

    const { data: created, error } = await this.supabase
      .from('notifications')
      .insert(data.map(toNotificationInsert))
      .select();

    if (error) throw new SupabaseQueryError(error);
    return created ?? [];
  }

  async findByUser(
    userId: string,
    chapterId: string,
    options: {
      limit: number;
      withholdChatFrom?: readonly string[];
      between?: BetweenNoticeFilter;
    },
  ): Promise<Notification[]> {
    const limit = clampListLimit(options.limit);
    const withheld = options.withholdChatFrom ?? [];
    // Two bounded reads, merged newest first (#7080): a busy chat writes a row
    // per message, and one read of the newest `limit` rows let those push a
    // task assignment or a reminder off the page, where neither the inbox nor
    // the badge could see it. Each kind now gets its own `limit`.
    const everyChatRow = this.rowsOf(userId, chapterId).eq(
      'data->target->>screen',
      'chat',
    );
    const chatRows = options.between
      ? everyChatRow.or(betweenRowsIn(options.between))
      : everyChatRow;
    const notFrom = withheld.length > 0 ? senderNotIn(withheld) : null;
    const [others, chat] = await Promise.all([
      readOnceShared(
        sharedReadKeys.newestNotices(chapterId, userId, limit),
        () => newestRows(this.rowsOf(userId, chapterId).or(NOT_CHAT), limit),
      ),
      // A block list too long for one URL withholds every chat row, so
      // there is nothing to read.
      notFrom === WITHHOLD_ALL
        ? Promise.resolve([])
        : notFrom
          ? newestRows(chatRows.or(notFrom), limit)
          : options.between
            ? newestRows(chatRows, limit)
            : readOnceShared(
                sharedReadKeys.newestChatNotices(chapterId, userId, limit),
                () => newestRows(chatRows, limit),
              ),
    ]);
    return [...others, ...chat].sort(newestFirst);
  }

  private rowsOf(userId: string, chapterId: string) {
    return this.supabase
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .eq('chapter_id', chapterId);
  }

  async findById(id: string, chapterId: string): Promise<Notification | null> {
    const { data, error } = await this.supabase
      .from('notifications')
      .select('*')
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .maybeSingle();

    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async update(
    id: string,
    userId: string,
    chapterId: string,
    patch: Pick<
      Partial<Notification>,
      'title' | 'data' | 'read_at' | 'created_at'
    >,
  ): Promise<void> {
    const row: TablesUpdate<'notifications'> = patch;
    const { error } = await this.supabase
      .from('notifications')
      .update(row)
      .eq('id', id)
      .eq('user_id', userId)
      .eq('chapter_id', chapterId);
    if (error) throw new SupabaseQueryError(error);
  }

  async markRead(
    id: string,
    userId: string,
    chapterId: string,
  ): Promise<Notification> {
    const patch: TablesUpdate<'notifications'> = {
      read_at: new Date().toISOString(),
    };
    const { data, error } = await this.supabase
      .from('notifications')
      .update(patch)
      .eq('id', id)
      .eq('user_id', userId)
      .eq('chapter_id', chapterId)
      .select()
      .single();

    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async markChatChannelRead(
    userId: string,
    chapterId: string,
    channelId: string,
    readThrough: string,
    threadRootId?: string,
  ): Promise<void> {
    // Which rows clear is `clear_chat_channel_notifications`' rule, which
    // `mark_channel_read` runs too.
    const { error } = await this.supabase.rpc(
      'clear_chat_channel_notifications',
      {
        p_chapter_id: chapterId,
        p_user_id: userId,
        p_channel_id: channelId,
        p_read_through: readThrough,
        p_thread_root_id: threadRootId ?? null,
      },
    );

    if (error) throw new SupabaseQueryError(error);
  }

  async markRequestRead(
    userId: string,
    chapterId: string,
    requestId: string,
  ): Promise<void> {
    const patch: TablesUpdate<'notifications'> = {
      read_at: new Date().toISOString(),
    };
    const { error } = await this.supabase
      .from('notifications')
      .update(patch)
      .eq('user_id', userId)
      .eq('chapter_id', chapterId)
      .eq('data->target->>requestId', requestId)
      .is('read_at', null);
    if (error) throw new SupabaseQueryError(error);
  }

  async markAllRead(
    userId: string,
    chapterId: string,
    readThrough: string,
    screens?: readonly string[],
    ids?: readonly string[],
  ): Promise<number> {
    const patch: TablesUpdate<'notifications'> = { read_at: readThrough };
    // `read_at is null` and the `created_at` bound, as in `markChatChannelRead`:
    // an earlier read keeps its own timestamp, and a row that lands after the
    // request began is one the member has not seen.
    let query = this.supabase
      .from('notifications')
      .update(patch)
      .eq('user_id', userId)
      .eq('chapter_id', chapterId)
      .is('read_at', null)
      .lte('created_at', readThrough);
    if (screens && screens.length > 0) {
      // The DTO admits only lowercase screen names, so nothing here needs
      // quoting inside the `in (...)` list.
      query = query
        .in('data->target->>screen', [...screens])
        // An ask to join a council is read by the list of who asked, by
        // `ids`, once it has loaded: a visit to the Directory alone doesn't
        // say it was seen (#9332).
        .not('data->target', 'cs', JSON.stringify(JOIN_REQUEST_NOTICE));
    }
    if (ids && ids.length > 0) {
      // One inbox entry's rows (#3948); the DTO admits only UUIDs.
      query = query.in('id', [...ids]);
    }
    const { data, error } = await query.select('id');

    if (error) throw new SupabaseQueryError(error);
    return data?.length ?? 0;
  }

  async deleteMany(
    userId: string,
    chapterId: string,
    ids: readonly string[],
  ): Promise<number> {
    // Scoped to the caller and the chapter as well as the ids: the table is
    // RLS-on with no policy, so this filter is the whole of the check. The
    // statement-level delete trigger pings `notif:<user>`, so the member's
    // other devices refetch.
    const { data, error } = await this.supabase
      .from('notifications')
      .delete()
      .eq('user_id', userId)
      .eq('chapter_id', chapterId)
      .in('id', [...ids])
      .select('id');

    if (error) throw new SupabaseQueryError(error);
    return data?.length ?? 0;
  }

  async deleteTaskCompletionRows(
    chapterId: string,
    taskId: string,
  ): Promise<number> {
    // Every member's completion rows for this task: the creator's and a
    // follower's alike, any round's. No time bound: the task is open now,
    // so none of them is true, and the database's clock never meets the
    // API's. `notifications_chapter_task_idx` serves the lookup. The
    // statement-level delete trigger pings each member's `notif:<user>`, so
    // their lists refetch.
    const { data, error } = await this.supabase
      .from('notifications')
      .delete()
      .eq('chapter_id', chapterId)
      .eq('data->target->>taskId', taskId)
      .or('data->target->>view.eq.review,data->>about.eq.task-completed')
      .select('id');

    if (error) throw new SupabaseQueryError(error);
    return data?.length ?? 0;
  }

  async deleteConversation(
    userId: string,
    chapterId: string,
    conversation: { channelId: string; threadRootId?: string },
    through: string,
  ): Promise<number> {
    // The same conversation `notificationSourceKey` groups in the inbox: one
    // channel's own rows, or one thread's (as `markChatChannelRead` splits
    // them), never a row that mentions the member, which is its own entry.
    // `data->>mentioned` is absent on most rows, hence the `is.null` arm.
    const query = this.supabase
      .from('notifications')
      .delete()
      .eq('user_id', userId)
      .eq('chapter_id', chapterId)
      .eq('data->target->>screen', 'chat')
      .eq('data->target->>channelId', conversation.channelId)
      .lte('created_at', through)
      .or('data->>mentioned.is.null,data->>mentioned.neq.true');
    const scoped = conversation.threadRootId
      ? query.eq('data->target->>threadRootId', conversation.threadRootId)
      : query.is('data->target->>threadRootId', null);
    const { data, error } = await scoped.select('id');

    if (error) throw new SupabaseQueryError(error);
    return data?.length ?? 0;
  }

  async rewriteChatMessageBody(
    chapterId: string,
    messageId: string,
    body: string,
    userIds: readonly string[],
  ): Promise<void> {
    const patch: TablesUpdate<'notifications'> = { body };
    // A channel's readers can be a whole chapter, so the list is chunked to
    // keep each request's URL inside the `in (...)` budget.
    for (const chunk of chunkIds([...userIds])) {
      const { error } = await this.supabase
        .from('notifications')
        .update(patch)
        .eq('chapter_id', chapterId)
        .eq('chat_message_id', messageId)
        .in('user_id', chunk)
        .neq('body', body);

      if (error) throw new SupabaseQueryError(error);
    }
  }
}

/**
 * The newest `limit` rows a read names. Always bounded (#4410): the history
 * only grows, and a read with no limit is cut at PostgREST's cap with no
 * error. `id` breaks ties between rows one statement wrote with the same
 * `now()`, so the cut is stable.
 */
async function newestRows(
  query: ReturnType<SupabaseNotificationRepository['rowsOf']>,
  limit: number,
): Promise<Notification[]> {
  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit);
  if (error) throw new SupabaseQueryError(error);
  return data ?? [];
}

/**
 * Every row that isn't a chat row. Three-valued logic does the work, so read
 * it before simplifying it: a row with no `target`, or no `screen`, is kept by
 * `is.null`, because a bare `neq.chat` is NULL on it and NULL does not match.
 */
const NOT_CHAT = 'data->target->>screen.is.null,data->target->>screen.neq.chat';

/** Newest first, `id` breaking ties as each read orders them. */
function newestFirst(a: Notification, b: Notification): number {
  if (a.created_at !== b.created_at) {
    return a.created_at < b.created_at ? 1 : -1;
  }
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

/**
 * The PostgREST `.or()` filter that keeps every row that isn't about a
 * conversation between chapters, and of the rest what
 * {@link BetweenNoticeFilter} lets through.
 */
function betweenRowsIn({
  places,
  requests,
  withholdFrom,
}: BetweenNoticeFilter): string {
  const ordinary = 'data->>between.is.null';
  const notFrom = withholdFrom.length > 0 ? senderNotIn(withholdFrom) : null;
  if (notFrom === WITHHOLD_ALL) return ordinary;
  const inPlace = places.map(({ channelId, since }) => {
    const channel = `data->target->>channelId.eq.${channelId}`;
    return since ? `and(${channel},created_at.gte."${since}")` : channel;
  });
  if (requests.length > 0) {
    inPlace.push(`data->target->>requestId.in.${inTextList(requests)}`);
  }
  if (inPlace.length === 0) return ordinary;
  const kept = `or(${inPlace.join(',')})`;
  return `${ordinary},${notFrom ? `and(${kept},${notFrom})` : kept}`;
}

/** `senderNotIn`'s answer when the list can't be sent: no chat row is served. */
const WITHHOLD_ALL = Symbol('withhold every chat row');

/**
 * The PostgREST `.or()` filter, for the chat read, that leaves out a chat row
 * from one of `senderIds` and a chat row with no recorded sender (#2715).
 *
 * `not.in` is true for a sender outside the list and NULL, so not a match,
 * for a row with no `senderId`. Every chat row written before the worker
 * recorded senders is therefore withheld from a member who has blocked anyone
 * in the chapter. Its sender can't be resolved (the row names the channel, not
 * the message), and a list that can't be evaluated is not an empty one.
 *
 * The ids are block-list rows, never client input; they are quoted anyway, as
 * every `.or()` string in this layer is.
 */
function senderNotIn(
  senderIds: readonly string[],
): string | typeof WITHHOLD_ALL {
  const list = inTextList(senderIds);
  // One ordered, limited query can't be chunked, and a list past the budget
  // would make the URL too long and fail the whole read (`chunk-ids.ts` has the
  // measurement). That takes a block list of about 80 members, so past it every
  // chat row is withheld instead: the fail-closed side, and still a history.
  if (inListCost(senderIds) > IN_FILTER_CHAR_BUDGET) {
    return WITHHOLD_ALL;
  }
  return `data->>senderId.not.in.${list}`;
}
