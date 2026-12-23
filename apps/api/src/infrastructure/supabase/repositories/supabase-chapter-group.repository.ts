import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import type {
  ChapterGroupChanges,
  IChapterGroupRepository,
} from '#domain/repositories/chapter-group.repository.interface';
import type {
  ChapterGroup,
  ChapterGroupMembership,
} from '#domain/entities/chapter-group.entity';
import { CHAPTER_GROUP_KINDS, groupKindOpensChannels } from '@repo/validation';
import { SupabaseQueryError } from '../supabase-query-error';
import { hasSharedRead, readOnceShared } from '../request-reads';
import { sharedReadKeys } from '../shared-read-keys';
import { fetchAllPages } from '../supabase.utils';

/**
 * The kinds of group that can open a channel, read from the one rule
 * (`groupKindOpensChannels`), so a kind added later is closed here until that
 * rule opens it.
 */
const CHANNEL_KINDS = CHAPTER_GROUP_KINDS.filter(groupKindOpensChannels);

/** Rows per membership page; the server's own cap may be lower. */
const MEMBERSHIP_PAGE = 1000;

/**
 * `chapter_groups` and who is in each (#4076): pledge classes, class years
 * and majors. Manual groups were removed (#6290), and the database refuses
 * the kind since `20261130163446_remove_manual_group_schema.sql`.
 */
@Injectable()
export class SupabaseChapterGroupRepository implements IChapterGroupRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  /** Shared inside a read-only scope (`readOnceShared`). */
  findByChapter(chapterId: string): Promise<ChapterGroup[]> {
    return readOnceShared(sharedReadKeys.chapterGroups(chapterId), () =>
      this.findByChapterQuery(chapterId),
    );
  }

  private async findByChapterQuery(chapterId: string): Promise<ChapterGroup[]> {
    const { data, error } = await this.supabase
      .from('chapter_groups')
      .select('*')
      .eq('chapter_id', chapterId)
      .order('created_at', { ascending: true });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async update(
    id: string,
    chapterId: string,
    changes: ChapterGroupChanges,
  ): Promise<ChapterGroup | null> {
    const { data, error } = await this.supabase
      .from('chapter_groups')
      .update(changes)
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findById(id: string, chapterId: string): Promise<ChapterGroup | null> {
    const { data, error } = await this.supabase
      .from('chapter_groups')
      .select('*')
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  /** Shared inside a bootstrap's sections (`readOnceShared`, #5755). */
  findMemberships(chapterId: string): Promise<ChapterGroupMembership[]> {
    return readOnceShared(sharedReadKeys.groupMemberships(chapterId), () =>
      this.findMembershipsQuery(chapterId),
    );
  }

  private findMembershipsQuery(
    chapterId: string,
  ): Promise<ChapterGroupMembership[]> {
    // Paged: the view has a row per member per group, past PostgREST's `max_rows` in a chapter of a few hundred,
    // and a short read would drop members from a group's list without error.
    // (group_id, user_id) is unique in the view, so the order is total.
    return fetchAllPages(
      (from, to, withCount) =>
        this.supabase
          .from('chapter_group_memberships')
          .select(
            'chapter_id, group_id, user_id, kind',
            withCount ? { count: 'exact' } : undefined,
          )
          .eq('chapter_id', chapterId)
          .order('group_id', { ascending: true })
          .order('user_id', { ascending: true })
          .range(from, to),
      { pageSize: MEMBERSHIP_PAGE },
    );
  }

  async findMemberIds(chapterId: string, groupId: string): Promise<string[]> {
    const rows = await fetchAllPages(
      (from, to, withCount) =>
        this.supabase
          .from('chapter_group_memberships')
          .select('user_id', withCount ? { count: 'exact' } : undefined)
          .eq('chapter_id', chapterId)
          .eq('group_id', groupId)
          .order('user_id', { ascending: true })
          .range(from, to),
      { pageSize: MEMBERSHIP_PAGE },
    );
    return rows.map((row) => row.user_id);
  }

  /**
   * Shared inside a bootstrap's sections (`readOnceShared`, #5755). When the
   * load is already reading every membership in the chapter (its mention
   * list), the caller's rows come from that read instead; if it fails, this
   * reads its own as before.
   */
  async findGroupIdsForUser(
    chapterId: string,
    userId: string,
  ): Promise<string[]> {
    if (hasSharedRead(sharedReadKeys.groupMemberships(chapterId))) {
      const all = await this.findMemberships(chapterId).catch(() => null);
      if (all) {
        return all
          .filter(
            (row) => row.user_id === userId && groupKindOpensChannels(row.kind),
          )
          .map((row) => row.group_id);
      }
    }
    return readOnceShared(
      `chapter_group_memberships:user:${chapterId}:${userId}`,
      () => this.findGroupIdsForUserQuery(chapterId, userId),
    );
  }

  private async findGroupIdsForUserQuery(
    chapterId: string,
    userId: string,
  ): Promise<string[]> {
    const { data, error } = await this.supabase
      .from('chapter_group_memberships')
      .select('group_id')
      .eq('chapter_id', chapterId)
      .eq('user_id', userId)
      // Only groups that can open a channel (`groupKindOpensChannels`).
      .in('kind', CHANNEL_KINDS);
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).map((row) => row.group_id);
  }

  async isNamedOnChannelList(
    chapterId: string,
    groupId: string,
  ): Promise<boolean> {
    const entry = `group:${groupId}`;
    const filter = `who_can_see.cs.{${entry}},who_can_post.cs.{${entry}}`;
    const [channels, categories] = await Promise.all([
      this.supabase
        .from('chat_channels')
        .select('id', { count: 'exact', head: true })
        .eq('chapter_id', chapterId)
        .or(filter),
      this.supabase
        .from('chat_channel_categories')
        .select('id', { count: 'exact', head: true })
        .eq('chapter_id', chapterId)
        .or(filter),
    ]);
    if (channels.error) throw new SupabaseQueryError(channels.error);
    if (categories.error) throw new SupabaseQueryError(categories.error);
    return (channels.count ?? 0) + (categories.count ?? 0) > 0;
  }
}
