import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type {
  FrappSupabaseClient,
  TablesInsert,
  TablesUpdate,
} from '../database.types';
import type {
  IMemberRepository,
  SelfAssignResult,
} from '#domain/repositories/member.repository.interface';
import { ChapterMemberIdentity, Member } from '#domain/entities/member.entity';
import { SupabaseQueryError } from '../supabase-query-error';
import {
  fetchAllById,
  toOneEmbed,
  type PagedQueryResult,
} from '../supabase.utils';
import {
  readOncePerRequest,
  readSharedInBurst,
  readOnceShared,
} from '../request-reads';
import { sharedReadKeys } from '../shared-read-keys';
import { forgetRequestContext } from '../request-context-cache';

/**
 * The caller's membership row in one chapter. `ChapterGuard` and the access
 * checks behind every chat route both ask this, so it is read once per request
 * (`request-reads.ts`, #3728) and exported for the guard, which is wired into
 * every module and so cannot inject the repository.
 */
export function readMemberByUserAndChapter(
  supabase: FrappSupabaseClient,
  userId: string,
  chapterId: string,
): Promise<Member | null> {
  const key = memberReadKey(userId, chapterId);
  return readOncePerRequest(key, () =>
    readSharedInBurst(key, async () => {
      const { data, error } = await supabase
        .from('members')
        .select('*')
        .eq('user_id', userId)
        .eq('chapter_id', chapterId)
        .maybeSingle();
      if (error) throw new SupabaseQueryError(error);
      return data;
    }),
  );
}

/** The request-store key `readMemberByUserAndChapter` reads under. */
export function memberReadKey(userId: string, chapterId: string): string {
  return `members:${userId}:${chapterId}`;
}

/**
 * The wire shape of the `users!members_user_id_fkey!inner(id, display_name)` embed, written out
 * because the types shim cannot infer it. Every field is optional: this
 * describes what PostgREST *might* hand back, and
 * `findChapterMemberIdentities` narrows it before anything downstream sees it.
 */
interface ChapterMemberIdentityRow {
  user_id?: string | null;
  role_ids?: unknown;
  users?:
    | { id?: string | null; display_name?: string | null }
    | { id?: string | null; display_name?: string | null }[]
    | null;
}

/** Rows asked for per roster page; a server cap below it still reads whole. */
const ROSTER_PAGE = 1000;

@Injectable()
export class SupabaseMemberRepository implements IMemberRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findById(id: string): Promise<Member | null> {
    const { data, error } = await this.supabase
      .from('members')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findByUserAndChapter(
    userId: string,
    chapterId: string,
  ): Promise<Member | null> {
    return readMemberByUserAndChapter(this.supabase, userId, chapterId);
  }

  /** Shared inside a bootstrap's sections (`readOnceShared`, #5755). */
  findByUser(userId: string): Promise<Member[]> {
    return readOnceShared(sharedReadKeys.memberships(userId), () =>
      this.findByUserQuery(userId),
    );
  }

  private async findByUserQuery(userId: string): Promise<Member[]> {
    const { data, error } = await this.supabase
      .from('members')
      .select('*')
      .eq('user_id', userId);
    if (error) throw new SupabaseQueryError(error);
    return data || [];
  }

  /**
   * The whole roster, read in pages (#4410): PostgREST cuts a response at its
   * `max_rows` with no error, and about 40 callers (mentions, pushes, RBAC,
   * billing seats) would silently miss every member past it. Paged by `id`
   * (`fetchAllById`), not by offset, because callers fan out to each member:
   * a member who joins or leaves mid-read can't make another appear twice or
   * go missing, as an offset window would. Counted on the first page, so a
   * roster under one page stays one request on these hot paths.
   */
  findByChapter(
    chapterId: string,
    userIds?: readonly string[],
  ): Promise<Member[]> {
    if (userIds !== undefined) {
      return this.findByChapterAndUserIds(chapterId, userIds);
    }
    // Shared inside a read-only scope (`readOnceShared`): the channel open
    // (#7465) reads the roster for its member list and again for its mention
    // picker. Outside a scope it reads every time.
    return readOnceShared(sharedReadKeys.roster(chapterId), () =>
      this.findByChapterQuery(chapterId),
    );
  }

  private async findByChapterAndUserIds(
    chapterId: string,
    userIds: readonly string[],
  ): Promise<Member[]> {
    const ids = [...new Set(userIds)];
    if (ids.length === 0) return [];
    const { data, error } = await this.supabase
      .from('members')
      .select('*')
      .eq('chapter_id', chapterId)
      .in('user_id', ids);
    if (error) throw new SupabaseQueryError(error);
    return data || [];
  }

  private findByChapterQuery(chapterId: string): Promise<Member[]> {
    return fetchAllById((after, withCount) => {
      const query = this.supabase
        .from('members')
        .select('*', withCount ? { count: 'exact' } : undefined)
        .eq('chapter_id', chapterId);
      return (after ? query.gt('id', after) : query)
        .order('id', { ascending: true })
        .limit(ROSTER_PAGE);
    });
  }

  async countByChapter(chapterId: string): Promise<number> {
    const { count, error } = await this.supabase
      .from('members')
      .select('id', { count: 'exact', head: true })
      .eq('chapter_id', chapterId);
    if (error) throw new SupabaseQueryError(error);
    return count ?? 0;
  }

  async findChapterMemberIdentities(
    chapterId: string,
  ): Promise<ChapterMemberIdentity[]> {
    // The `users` embed rather than a second round trip through
    // `userRepo.findByIds`: the inner join both drops members whose user row is
    // gone and keeps the chapter predicate in the same statement as the lookup,
    // which is this repo's multi-tenancy rule (same shape as the
    // `chat_channels!inner(chapter_id)` embeds elsewhere). The FK is named
    // because `members.chat_timeout_by` also reaches `users` (#6079), and a
    // bare `users!inner(...)` is then refused as ambiguous (PGRST201, #6121).
    //
    // Paged by `id` and counted as `findByChapter` is, for the same reasons: a
    // cut roster makes members past it unmentionable (#4410).
    const data = await fetchAllById<ChapterMemberIdentityRow & { id: string }>(
      (after, withCount) => {
        const query = this.supabase
          .from('members')
          .select(
            'id, user_id, role_ids, users!members_user_id_fkey!inner(id, display_name)',
            withCount ? { count: 'exact' } : undefined,
          )
          .eq('chapter_id', chapterId);
        return (after ? query.gt('id', after) : query)
          .order('id', { ascending: true })
          .limit(ROSTER_PAGE) as unknown as PromiseLike<
          PagedQueryResult<ChapterMemberIdentityRow & { id: string }> & {
            count?: number | null;
          }
        >;
      },
    );

    // Narrowed, never cast. `database.types.ts` is a hand-rolled shim whose
    // `Relationships` are declared structurally rather than as literals, so
    // postgrest-js cannot infer an embed's shape and hands back a loose row.
    // A blind cast would turn a schema drift — an embed that arrives as an
    // array, or a null `display_name` — into an undefined flowing on to the
    // mention resolver, where it would throw inside `fold()` on the send hot
    // path. Dropping the row instead costs one member's mentionability.
    const identities: ChapterMemberIdentity[] = [];
    for (const row of data) {
      const user = toOneEmbed(row?.users);
      const userId = user?.id ?? row?.user_id;
      if (typeof userId !== 'string' || typeof user?.display_name !== 'string')
        continue;
      // A malformed `role_ids` costs this member their role mentions, never
      // their name mentions.
      const roleIds = Array.isArray(row?.role_ids)
        ? row.role_ids.filter((id): id is string => typeof id === 'string')
        : [];
      identities.push({
        user_id: userId,
        display_name: user.display_name,
        role_ids: roleIds,
      });
    }
    return identities;
  }

  async findShownNicknames(
    chapterId: string,
    userIds?: readonly string[],
  ): Promise<Map<string, string>> {
    const shown = new Map<string, string>();
    if (userIds && userIds.length === 0) return shown;
    let query = this.supabase
      .from('members')
      .select('user_id, nickname')
      .eq('chapter_id', chapterId)
      .not('nickname', 'is', null);
    if (userIds) query = query.in('user_id', [...userIds]);
    // Both reads at once: a chat push waits on this, so the switch and the
    // names cost one round trip of latency, not two.
    const [chapterRead, nicknameRead] = await Promise.all([
      this.supabase
        .from('chapters')
        .select('nicknames_enabled')
        .eq('id', chapterId)
        .maybeSingle(),
      query,
    ]);
    if (chapterRead.error) throw new SupabaseQueryError(chapterRead.error);
    if (nicknameRead.error) throw new SupabaseQueryError(nicknameRead.error);
    const enabled = (chapterRead.data as { nicknames_enabled?: boolean } | null)
      ?.nicknames_enabled;
    if (enabled === false) return shown;
    const data = nicknameRead.data;
    for (const row of (data ?? []) as {
      user_id?: unknown;
      nickname?: unknown;
    }[]) {
      if (typeof row.user_id !== 'string' || typeof row.nickname !== 'string')
        continue;
      const nickname = row.nickname.trim();
      if (nickname) shown.set(row.user_id, nickname);
    }
    return shown;
  }

  async create(memberData: TablesInsert<'members'>): Promise<Member> {
    const { data, error } = await this.supabase
      .from('members')
      .insert(memberData)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    forgetRequestContext(memberData.chapter_id);
    return data;
  }

  async update(
    id: string,
    memberData: TablesUpdate<'members'>,
  ): Promise<Member> {
    const { data, error } = await this.supabase
      .from('members')
      .update(memberData)
      .eq('id', id)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    forgetRequestContext(data.chapter_id);
    return data;
  }

  async clearChatTimeout(
    id: string,
    expectedUntil: string,
  ): Promise<Member | null> {
    const { data, error } = await this.supabase
      .from('members')
      .update({
        chat_timeout_until: null,
        chat_timeout_by: null,
      })
      .eq('id', id)
      .eq('chat_timeout_until', expectedUntil)
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  /**
   * Copied by `scheduled_work_due` (chat_timeouts): widen this and widen that too,
   * or the probe skips the rows only this read finds (#6061).
   */
  async findEndedChatTimeouts(at: string, limit: number): Promise<Member[]> {
    const { data, error } = await this.supabase
      .from('members')
      .select('*')
      .not('chat_timeout_until', 'is', null)
      .lte('chat_timeout_until', at)
      .order('chat_timeout_until', { ascending: true })
      .limit(limit);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async completeOnboarding(
    id: string,
  ): Promise<{ member: Member; changed: boolean }> {
    const { data, error } = await this.supabase
      .from('members')
      .update({ has_completed_onboarding: true })
      .eq('id', id)
      .eq('has_completed_onboarding', false)
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    if (data) forgetRequestContext(data.chapter_id);
    if (data) return { member: data, changed: true };
    // Already done: read the row as it stands.
    return {
      member: await this.update(id, { has_completed_onboarding: true }),
      changed: false,
    };
  }

  async setRoleIds(
    chapterId: string,
    memberId: string,
    expectedRoleIds: string[],
    roleIds: string[],
  ): Promise<Member | null> {
    const { data, error } = await this.supabase.rpc('set_member_role_ids', {
      p_chapter_id: chapterId,
      p_member_id: memberId,
      p_expected: expectedRoleIds,
      p_role_ids: roleIds,
    });
    if (error) throw new SupabaseQueryError(error);
    forgetRequestContext(chapterId);
    return data?.[0] ?? null;
  }

  async setSelfAssignedRole(
    chapterId: string,
    memberId: string,
    roleId: string,
    join: boolean,
  ): Promise<SelfAssignResult> {
    const { data, error } = await this.supabase.rpc('self_assign_role', {
      p_chapter_id: chapterId,
      p_member_id: memberId,
      p_role_id: roleId,
      p_join: join,
    });
    if (error) throw new SupabaseQueryError(error);
    forgetRequestContext(chapterId);
    return data?.[0] ?? { outcome: 'not_assignable', role_ids: null };
  }

  async delete(id: string): Promise<void> {
    const { error } = await this.supabase.from('members').delete().eq('id', id);
    if (error) throw new SupabaseQueryError(error);
    // The row is gone and named no chapter here: every chapter's.
    forgetRequestContext();
  }

  async transferPresidencyAtomic(
    chapterId: string,
    currentMemberId: string,
    targetMemberId: string,
    presidentRoleId: string,
  ): Promise<boolean> {
    const { data, error } = await this.supabase.rpc('transfer_presidency', {
      p_chapter_id: chapterId,
      p_current_member_id: currentMemberId,
      p_target_member_id: targetMemberId,
      p_president_role_id: presidentRoleId,
    });
    if (error) throw new SupabaseQueryError(error);
    forgetRequestContext(chapterId);
    // The RPC returns both updated member rows on success, or zero rows when the
    // current member no longer holds the President role in the chapter (race lost
    // / not eligible). The target-missing case raises in SQL and surfaces via
    // `error` above, not as a short row set.
    return (data ?? []).length === 2;
  }

  async claimPresidencyAtomic(
    chapterId: string,
    claimingMemberId: string,
    eligibleRoleId: string,
    presidentRoleId: string,
  ): Promise<boolean> {
    const { data, error } = await this.supabase.rpc('claim_presidency', {
      p_chapter_id: chapterId,
      p_claiming_member_id: claimingMemberId,
      p_eligible_role_id: eligibleRoleId,
      p_president_role_id: presidentRoleId,
    });
    if (error) throw new SupabaseQueryError(error);
    forgetRequestContext(chapterId);
    // `false` => the chapter's needs_president flag was already clear (race
    // lost to another claimant, or the chapter no longer needs one). The
    // claiming-member-vanished case raises in SQL and surfaces via `error`.
    return data === true;
  }
}
