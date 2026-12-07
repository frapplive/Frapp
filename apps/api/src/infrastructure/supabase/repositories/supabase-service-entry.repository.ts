import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient, TablesInsert } from '../database.types';
import { IServiceEntryRepository } from '#domain/repositories/service-entry.repository.interface';
import {
  PendingServiceEntry,
  ServiceEntry,
  ServiceEntryFilters,
  ServiceLeaderboardRow,
} from '#domain/entities/service-entry.entity';
import { createKeyCollision } from '../create-key-collision';
import { SupabaseQueryError } from '../supabase-query-error';
import {
  fetchCountedPages,
  toOneEmbed,
  type PagedQueryResult,
} from '../supabase.utils';
import { PG_UNIQUE_VIOLATION } from '#domain/constants/postgres-error-codes';

/**
 * An entry, with the `member:users!service_entries_user_id_fkey(...)`
 * embed when it was asked for, written out because the types shim cannot infer an embed's shape
 * (`supabase-member.repository.ts` has the same note). The embed is narrowed
 * by {@link memberName}, never trusted.
 */
type EntryRow = ServiceEntry & {
  member?:
    | { display_name?: string | null }
    | { display_name?: string | null }[]
    | null;
};

/** The embedded member's display name, or empty when there is none. */
function memberName(member: EntryRow['member']): string {
  const user = toOneEmbed(member);
  return typeof user?.display_name === 'string' ? user.display_name : '';
}

@Injectable()
export class SupabaseServiceEntryRepository implements IServiceEntryRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findById(id: string, chapterId: string): Promise<ServiceEntry | null> {
    const { data, error } = await this.supabase
      .from('service_entries')
      .select('*')
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findByIds(
    chapterId: string,
    ids: readonly string[],
  ): Promise<ServiceEntry[]> {
    if (ids.length === 0) return [];
    const { data, error } = await this.supabase
      .from('service_entries')
      .select('*')
      .eq('chapter_id', chapterId)
      .in('id', [...ids]);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findByChapterFiltered(
    chapterId: string,
    filters: ServiceEntryFilters,
  ): Promise<ServiceEntry[]> {
    return this.readFiltered(chapterId, filters, false);
  }

  async findPendingWithMemberNames(
    chapterId: string,
  ): Promise<PendingServiceEntry[]> {
    const rows = await this.readFiltered(
      chapterId,
      { status: 'PENDING' },
      true,
    );
    return rows.map(({ member, ...entry }) => ({
      ...entry,
      member_name: memberName(member),
    }));
  }

  /**
   * The chapter's entries under `filters`, newest first, each with its
   * member's name embedded when `withMember` is set: one rule for the
   * officer list and Activity's approvals.
   */
  private async readFiltered(
    chapterId: string,
    filters: ServiceEntryFilters,
    withMember: boolean,
  ): Promise<EntryRow[]> {
    // Paged: PostgREST caps a response at 1000 rows with no error, and every member logs
    // entries, so the officer list lost its oldest entries past the cap. `id`
    // breaks a `created_at` tie, so the order is total across pages.
    const { rows } = await fetchCountedPages<EntryRow>(
      (from, to, withCount) => {
        let query = this.supabase
          .from('service_entries')
          // The member by `user_id`'s own key: `reviewed_by` points at
          // `users` too, so a bare `users(...)` embed is ambiguous (PGRST201).
          // Both projections stay inline, where the embed guard
          // (`chat-message-channel-embed.spec.ts`) reads them.
          .select(
            withMember
              ? '*, member:users!service_entries_user_id_fkey(display_name)'
              : '*',
            withCount ? { count: 'exact' } : undefined,
          )
          .eq('chapter_id', chapterId);

        // Each filter is applied only when supplied, so an empty filter set
        // reads the whole chapter's list.
        if (filters.status) query = query.eq('status', filters.status);
        if (filters.userId) query = query.eq('user_id', filters.userId);
        // Bounds are inclusive and compare against `date` (the day the
        // service happened), not created_at — a range means what the officer
        // picking it expects.
        if (filters.startDate) query = query.gte('date', filters.startDate);
        if (filters.endDate) query = query.lte('date', filters.endDate);

        return query
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to) as unknown as PromiseLike<
          PagedQueryResult<EntryRow> & { count?: number | null }
        >;
      },
      { pageSize: 1000 },
    );
    return rows;
  }

  /**
   * Paged, like the points leaderboard: `max_rows` caps an RPC's result set
   * with a 200 and no error (#1695). Counted, so a board that fits one page is
   * one statement, with no trailing empty request for an approval to land
   * before. The order is the function's own (`total_minutes` descending, then
   * name in Postgres's collation, which a sort here couldn't reproduce) with
   * `user_id` last, so it is total and two members sharing minutes and a name
   * can't repeat or vanish at a page boundary. Past one page an approval
   * landing between pages can still move a member across a boundary; the Map
   * keeps a repeated member once, and callers sum these rows.
   */
  async leaderboard(
    chapterId: string,
    range: { startDate?: string; endDate?: string },
  ): Promise<ServiceLeaderboardRow[]> {
    const { rows } = await fetchCountedPages<ServiceLeaderboardRow>(
      (from, to, withCount) =>
        this.supabase
          .rpc(
            'get_service_leaderboard',
            {
              p_chapter_id: chapterId,
              p_start_date: range.startDate ?? null,
              p_end_date: range.endDate ?? null,
            },
            withCount ? { count: 'exact' } : undefined,
          )
          .order('total_minutes', { ascending: false })
          .order('member_name', { ascending: true })
          .order('user_id', { ascending: true })
          .range(from, to),
      { pageSize: 1000 },
    );
    const byMember = new Map<string, ServiceLeaderboardRow>();
    for (const row of rows) {
      if (!byMember.has(row.user_id)) byMember.set(row.user_id, row);
    }
    return [...byMember.values()];
  }

  /**
   * Insert, and translate a hit on `service_entries_chapter_proof_path_key`
   * into "here is the entry that already holds this proof file". The id an
   * insert names is freshly minted (`ServiceEntryService.create`), and the
   * create key's index is checked first, so any other `23505` here means the
   * path is taken. That happens when two creates for
   * one receipt (a resend after a lost response) race past the service's own
   * lookup. A null re-read means that entry was deleted between the failed
   * insert and the read, and the original error is the honest answer.
   *
   * A hit on `idx_service_entries_create_dedupe` instead throws
   * `CreateKeyTakenError`: the request's idempotency key is already on an
   * entry, and the service decides whether that entry answers it (#3984).
   */
  async create(data: TablesInsert<'service_entries'>): Promise<ServiceEntry> {
    const { data: created, error } = await this.supabase
      .from('service_entries')
      .insert(data)
      .select()
      .single();

    if (error) {
      const keyTaken = createKeyCollision(
        error,
        'service_entries',
        data.chapter_id,
        data.client_message_id,
      );
      if (keyTaken) throw keyTaken;
      if (
        error.code === PG_UNIQUE_VIOLATION &&
        data.proof_path &&
        data.chapter_id
      ) {
        const holder = await this.findByProofPath(
          data.chapter_id,
          data.proof_path,
        );
        if (holder) return holder;
      }
      throw new SupabaseQueryError(error);
    }
    return created;
  }

  async findByClientMessageId(
    chapterId: string,
    clientMessageId: string,
  ): Promise<ServiceEntry | null> {
    const { data, error } = await this.supabase
      .from('service_entries')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('client_message_id', clientMessageId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data ?? null;
  }

  async findByProofPath(
    chapterId: string,
    proofPath: string,
  ): Promise<ServiceEntry | null> {
    const { data, error } = await this.supabase
      .from('service_entries')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('proof_path', proofPath)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async countByProofPath(
    chapterId: string,
    proofPath: string,
  ): Promise<number> {
    const { count, error } = await this.supabase
      .from('service_entries')
      .select('id', { count: 'exact', head: true })
      .eq('chapter_id', chapterId)
      .eq('proof_path', proofPath);
    if (error) throw new SupabaseQueryError(error);
    return count ?? 0;
  }

  async rejectIfPending(
    id: string,
    chapterId: string,
    reviewerId: string,
    reviewComment: string | null,
  ): Promise<ServiceEntry | null> {
    const { data, error } = await this.supabase
      .from('service_entries')
      .update({
        status: 'REJECTED',
        reviewed_by: reviewerId,
        review_comment: reviewComment,
      })
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .eq('status', 'PENDING')
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async approveAtomic(
    id: string,
    chapterId: string,
    reviewerId: string,
    reviewComment: string | null,
    points: number,
  ): Promise<ServiceEntry | null> {
    const { data, error } = await this.supabase.rpc('approve_service_entry', {
      p_entry_id: id,
      p_chapter_id: chapterId,
      p_reviewer_id: reviewerId,
      p_review_comment: reviewComment,
      p_points: points,
    });
    if (error) throw new SupabaseQueryError(error);
    const rows = data ?? [];
    return rows.length > 0 ? rows[0] : null;
  }

  async deleteIfPending(
    id: string,
    chapterId: string,
  ): Promise<ServiceEntry | null> {
    const { data, error } = await this.supabase
      .from('service_entries')
      .delete()
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .eq('status', 'PENDING')
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }
}
