import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import { fetchAllPages, fetchCountedPages } from '../supabase.utils';
import type {
  FrappSupabaseClient,
  TablesInsert,
  TablesUpdate,
} from '../database.types';
import type { IChatChannelRepository } from '#domain/repositories/chat.repository.interface';
import type {
  ChatChannel,
  ChatChannelPushRouting,
  ChatChannelRow,
  ListedChatChannel,
  SharedChannelRow,
} from '#domain/entities/chat.entity';
import { BETWEEN_CHAPTERS_TYPES, isBetweenChapters } from '@repo/validation';
import { PG_UNIQUE_VIOLATION } from '#domain/constants/postgres-error-codes';
import { SupabaseQueryError } from '../supabase-query-error';
import { hasSharedRead, readOnceShared } from '../request-reads';
import { sharedReadKeys } from '../shared-read-keys';

/**
 * A DM's member ids as Postgres returns a `uuid[]`: lowercase, sorted. The
 * route accepts any `@IsUUID()`, uppercase included, and `findDm` compares the
 * stored ids as strings, so an uppercase id would never match its own pair.
 * Now that `createDm` re-reads the pair after a `23505`, that miss would be a
 * 500 on every retry rather than a duplicate DM.
 */
function dmPair(memberIds: string[]): string[] {
  return memberIds.map((id) => id.toLowerCase()).sort();
}

/**
 * A channel's row and the album it keeps. The key is named because an album
 * points at channels twice: the one it keeps and the one it is limited to.
 */
const LISTED_COLUMNS =
  '*, kept_album:photo_albums!photo_albums_channel_id_fkey(id)';
/** At most one, but PostgREST can't tell from a partial unique index. */
type ChannelWithAlbum = ListedChatChannel & { kept_album?: { id: string }[] };

/**
 * Asked of what a read returns, not only of its query: an early read can hand
 * these methods rows no query of theirs chose (`readOnceShared`).
 */
const isChaptersOwn = (channel: ChatChannelRow): channel is ChatChannel =>
  !isBetweenChapters(channel);

const chaptersOwn = (channel: ChatChannelRow | null): ChatChannel | null =>
  channel && isChaptersOwn(channel) ? channel : null;

/** The same as a filter, for a statement that answers or writes by itself. */
const BETWEEN_CHAPTERS = `(${BETWEEN_CHAPTERS_TYPES.join(',')})`;

@Injectable()
export class SupabaseChatChannelRepository implements IChatChannelRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  /**
   * Shared inside a read-only scope (`readOnceShared`): the channel open read
   * (#7465) runs several route handlers' access checks on one channel, and
   * each would read its row again. Outside a scope it reads every time. Where
   * the scope has the chapter's whole list, the row is picked out of it, as
   * {@link findByIds} does.
   */
  async findById(id: string, chapterId: string): Promise<ChatChannel | null> {
    const channel = await readOnceShared(
      sharedReadKeys.channel(chapterId, id),
      async () => {
        const listed = await this.fromSharedList(chapterId);
        return (
          listed?.find((row) => row.id === id) ??
          this.findByIdQuery(id, chapterId)
        );
      },
    );
    return chaptersOwn(channel);
  }

  /**
   * The chapter's list, when this scope has already read it. Null when it
   * hasn't, or that read failed. A channel made after it was read is missing
   * from it, so a caller reads any id it didn't answer.
   */
  private async fromSharedList(
    chapterId: string,
  ): Promise<ListedChatChannel[] | null> {
    if (!hasSharedRead(sharedReadKeys.chapterChannels(chapterId))) return null;
    return this.findByChapter(chapterId).catch(() => null);
  }

  private async findByIdQuery(
    id: string,
    chapterId: string,
  ): Promise<ChatChannelRow | null> {
    const { data, error } = await this.supabase
      .from('chat_channels')
      .select('*')
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findSharedById(id: string): Promise<SharedChannelRow | null> {
    const { data, error } = await this.supabase
      .from('chat_channels')
      .select('*')
      .eq('id', id)
      .in('type', BETWEEN_CHAPTERS_TYPES)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data as SharedChannelRow | null;
  }

  /** Shared inside a bootstrap's sections (`readOnceShared`, #5755). */
  async findByChapter(chapterId: string): Promise<ListedChatChannel[]> {
    const channels = await readOnceShared(
      sharedReadKeys.chapterChannels(chapterId),
      () => this.findByChapterQuery(chapterId),
    );
    return channels.filter(isChaptersOwn);
  }

  /**
   * Paged (#6269): PostgREST caps a response at 1000 rows with no error, and
   * DMs and group DMs are channels too, so a chapter with many members passes
   * that sooner than its channel list suggests; an unpaged read dropped the
   * newest channels from the list and bootstrap. `id` breaks a `created_at`
   * tie, so the order is total and tied rows don't repeat or skip at a page
   * boundary.
   *
   * Counted, so a chapter under one page stays one request on this hot path
   * (bootstrap, `GET /v1/channels`) with no empty page after. A read of
   * several pages is offset paging, so a channel deleted ahead of the window
   * between two pages shifts it and one live channel is missed until the next
   * load. That needs more than 1000 channels and a delete inside the gap, and
   * `fetchAllById`, which avoids it, costs every chapter an empty page.
   *
   * The album a channel keeps comes with its row, not in a call of its own,
   * because this read is on the way to every first screen. `read_first_screen`
   * says it the same way.
   */
  private async findByChapterQuery(
    chapterId: string,
  ): Promise<ListedChatChannel[]> {
    const { rows } = await fetchCountedPages(
      (from, to, withCount) =>
        this.supabase
          .from('chat_channels')
          .select(LISTED_COLUMNS, withCount ? { count: 'exact' } : undefined)
          .eq('chapter_id', chapterId)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      { pageSize: 1000 },
    );
    return (rows as unknown as ChannelWithAlbum[]).map(
      ({ kept_album, ...channel }) => ({
        ...channel,
        photo_album_id: kept_album?.[0]?.id ?? null,
      }),
    );
  }

  /**
   * Paged over a total order: PostgREST caps a
   * response at 1000 rows with no error, and a channel dropped here would be
   * left out of what the category editor says a save moves.
   */
  async findInCategoryTakingLists(
    chapterId: string,
    categoryId: string,
  ): Promise<ChatChannel[]> {
    const channels = await fetchAllPages(
      (from, to, withCount) =>
        this.supabase
          .from('chat_channels')
          .select('*', withCount ? { count: 'exact' } : undefined)
          .eq('chapter_id', chapterId)
          .eq('category_id', categoryId)
          .in('type', ['PUBLIC', 'ROLE_GATED'])
          .eq('is_audit_log', false)
          .order('display_order', { ascending: true, nullsFirst: false })
          .order('name', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      { pageSize: 1000 },
    );
    return channels.filter(isChaptersOwn);
  }

  async findByIds(chapterId: string, ids: string[]): Promise<ChatChannel[]> {
    if (!ids.length) return [];
    // Inside a bootstrap that is already reading the chapter's whole list (its
    // `channels` section), pick these rows out of it: a read saved for each
    // section that resolves ids (unread counts, pins; #5755).
    const listed = await this.fromSharedList(chapterId);
    if (listed) {
      const wanted = new Set(ids);
      const found = listed.filter((channel) => wanted.has(channel.id));
      for (const channel of found) wanted.delete(channel.id);
      if (wanted.size === 0) return found;
      return [...found, ...(await this.findByIdsQuery(chapterId, [...wanted]))];
    }
    return this.findByIdsQuery(chapterId, ids);
  }

  private async findByIdsQuery(
    chapterId: string,
    ids: string[],
  ): Promise<ChatChannel[]> {
    // `chapter_id` is load-bearing, not defensive: `filterAccessibleChannelIds`
    // asserts `isChapterMember` from membership on this chapter alone. An
    // unscoped `.in('id', ids)` would return foreign PUBLIC channels as accessible.
    const { data, error } = await this.supabase
      .from('chat_channels')
      .select('*')
      .eq('chapter_id', chapterId)
      .in('id', ids);
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).filter(isChaptersOwn);
  }

  async findPushRouting(
    channelId: string,
  ): Promise<ChatChannelPushRouting | null> {
    const { data, error } = await this.supabase
      .from('chat_channels')
      .select(
        'id, chapter_id, name, is_read_only, type, member_ids, who_can_see, who_can_post, default_notification_level',
      )
      .eq('id', channelId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findDm(
    chapterId: string,
    memberIds: string[],
  ): Promise<ChatChannel | null> {
    const sorted = dmPair(memberIds);
    const { data, error } = await this.supabase
      .from('chat_channels')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('type', 'DM')
      .contains('member_ids', sorted);
    if (error) throw new SupabaseQueryError(error);
    // Both sides lowercased, as `dmPair` does the ids asked for.
    const match = (data as ChatChannel[])?.find(
      (ch) =>
        ch.member_ids &&
        ch.member_ids.length === sorted.length &&
        dmPair(ch.member_ids).every((id, i) => id === sorted[i]),
    );
    return match ?? null;
  }

  /**
   * Insert, and translate a hit on `chat_channels_dm_pair_key` into "here is
   * the DM the other call created" (#2788).
   *
   * **Not an upsert, and it cannot be one.** The index is unique on
   * `(chapter_id, least(member_ids[1], member_ids[2]),
   * greatest(member_ids[1], member_ids[2]))` where `type = 'DM'`, and PostgREST
   * will not use an expression or partial index as an `ON CONFLICT` arbiter
   * (`SupabaseChatMessageReportRepository.create` hits the same limit).
   *
   * So: insert, and on `23505` re-select the pair. A DM insert names no id and
   * never sets `is_default` (so `chat_channels_one_default_per_chapter` cannot
   * fire), which leaves the pair index as the only unique key it can hit: a
   * `23505` here means this pair's DM exists. A null re-select means that DM
   * was deleted between the failed insert and the read; surfacing the original
   * error is the honest answer, and a retry then creates it.
   */
  async createDm(chapterId: string, memberIds: string[]): Promise<ChatChannel> {
    const sorted = dmPair(memberIds);
    const { data, error } = await this.supabase
      .from('chat_channels')
      .insert({
        chapter_id: chapterId,
        name: `dm-${sorted.join('-')}`,
        type: 'DM',
        member_ids: sorted,
      })
      .select()
      .single();

    if (error) {
      if (error.code === PG_UNIQUE_VIOLATION) {
        const winner = await this.findDm(chapterId, sorted);
        if (winner) return winner;
      }
      throw new SupabaseQueryError(error);
    }

    return data as ChatChannel;
  }

  async findByName(
    chapterId: string,
    name: string,
  ): Promise<ChatChannel | null> {
    const { data, error } = await this.supabase
      .from('chat_channels')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('name', name)
      // In the query, or a council's own channel of the same name would make
      // this two rows, which is an error.
      .not('type', 'in', BETWEEN_CHAPTERS)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return chaptersOwn(data);
  }

  async findAuditLog(chapterId: string): Promise<ChatChannel | null> {
    const { data, error } = await this.supabase
      .from('chat_channels')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('is_audit_log', true)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return chaptersOwn(data);
  }

  async createMany(rows: TablesInsert<'chat_channels'>[]): Promise<void> {
    const { error } = await this.supabase.from('chat_channels').insert(rows);
    if (error) throw new SupabaseQueryError(error);
  }

  async create(data: TablesInsert<'chat_channels'>): Promise<ChatChannel> {
    const { data: created, error } = await this.supabase
      .from('chat_channels')
      .insert(data)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return created as ChatChannel;
  }

  async update(
    id: string,
    chapterId: string,
    data: TablesUpdate<'chat_channels'>,
  ): Promise<ChatChannel> {
    const { data: updated, error } = await this.supabase
      .from('chat_channels')
      .update(data)
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .not('type', 'in', BETWEEN_CHAPTERS)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return updated as ChatChannel;
  }

  /**
   * Via the `set_chat_channel_default` RPC, so the old default is unset and
   * this one set in one transaction, serialized per chapter (see its
   * migration). Two app-side updates would leave the chapter with no default
   * when the second failed, and race into the unique index under two
   * officers at once.
   */
  async setDefault(id: string, chapterId: string): Promise<ChatChannel | null> {
    const { data, error } = await this.supabase.rpc(
      'set_chat_channel_default',
      { p_channel_id: id, p_chapter_id: chapterId },
    );
    if (error) throw new SupabaseQueryError(error);
    return data?.[0] ?? null;
  }

  /**
   * Via the `reorder_chat_channels` RPC, so the whole section is renumbered
   * in one transaction, serialized per chapter (see its migration). One
   * update per row would leave a half-renumbered section, with two rows on
   * one number, when a later one failed or a second officer dragged at once.
   */
  async reorder(
    chapterId: string,
    categoryId: string | null,
    channelIds: string[],
  ): Promise<ChatChannel[]> {
    const { data, error } = await this.supabase.rpc('reorder_chat_channels', {
      p_chapter_id: chapterId,
      p_category_id: categoryId,
      p_channel_ids: channelIds,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async delete(id: string, chapterId: string): Promise<void> {
    const { error } = await this.supabase
      .from('chat_channels')
      .delete()
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .not('type', 'in', BETWEEN_CHAPTERS);
    if (error) throw new SupabaseQueryError(error);
  }

  /**
   * Atomic leave (#348) via the `leave_group_dm` RPC — see its migration
   * comment for why a plain app-side read-modify-write `update()` is unsafe
   * under concurrent leaves. `null` means the RPC matched zero rows (wrong
   * chapter, or the channel is no longer a GROUP_DM); the caller has already
   * proven both via `assertChannelAccess` immediately before calling this, so
   * that should not happen outside a genuine race with a concurrent
   * `deleteChannel`/`updateChannel` — treated as "not found" either way.
   */
  async leaveGroupDm(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<ChatChannel | null> {
    const { data, error } = await this.supabase.rpc('leave_group_dm', {
      p_channel_id: channelId,
      p_chapter_id: chapterId,
      p_user_id: userId,
    });
    if (error) throw new SupabaseQueryError(error);
    return (data ?? [])[0] ?? null;
  }

  /**
   * `array_append` in SQL rather than read-then-`update()`, for the reason
   * {@link leaveGroupDm} gives: two officers adding different members at once
   * would otherwise each write their own array and drop the other's add. See
   * `20260928170000_chat_private_channel_members.sql`.
   */
  async addPrivateChannelMember(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<ChatChannel | null> {
    const { data, error } = await this.supabase.rpc(
      'add_private_channel_member',
      { p_channel_id: channelId, p_chapter_id: chapterId, p_user_id: userId },
    );
    if (error) throw new SupabaseQueryError(error);
    return (data ?? [])[0] ?? null;
  }

  /**
   * The RPC holds the last-member guard in its `WHERE`, so two concurrent
   * removals of a channel's last two current members cannot both succeed.
   */
  async removePrivateChannelMember(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<ChatChannel | null> {
    const { data, error } = await this.supabase.rpc(
      'remove_private_channel_member',
      { p_channel_id: channelId, p_chapter_id: chapterId, p_user_id: userId },
    );
    if (error) throw new SupabaseQueryError(error);
    return (data ?? [])[0] ?? null;
  }

  async removeUserFromPrivateChannels(
    chapterId: string,
    userId: string,
  ): Promise<string[]> {
    const { data, error } = await this.supabase.rpc(
      'remove_user_from_private_channels',
      { p_chapter_id: chapterId, p_user_id: userId },
    );
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async removeUserFromChannelAccessLists(
    chapterId: string,
    userId: string,
  ): Promise<string[]> {
    const { data, error } = await this.supabase.rpc('chat_access_strip_user', {
      p_chapter_id: chapterId,
      p_user_id: userId,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }
}
