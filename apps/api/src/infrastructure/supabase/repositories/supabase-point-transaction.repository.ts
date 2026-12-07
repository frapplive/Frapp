import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient, TablesInsert } from '../database.types';
import {
  IPointTransactionRepository,
  PointTransactionDuplicateError,
  type ListChapterPointTransactionsOptions,
  type PointsLeaderboardRow,
  type PointsLeaderboardWindow,
} from '#domain/repositories/point-transaction.repository.interface';
import { PG_UNIQUE_VIOLATION } from '#domain/constants/postgres-error-codes';
import { PointTransaction } from '#domain/entities/point-transaction.entity';
import { SupabaseQueryError } from '../supabase-query-error';
import { fetchAllById, fetchCountedPages } from '../supabase.utils';

/** Newest first, `id` breaking a `created_at` tie (one award's rows share `now()`). */
function newestFirst(a: PointTransaction, b: PointTransaction): number {
  const byTime = Date.parse(b.created_at) - Date.parse(a.created_at);
  if (byTime !== 0) return byTime;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

/** `get_points_leaderboard`'s own order: total descending, then `user_id`. */
function byRank(a: PointsLeaderboardRow, b: PointsLeaderboardRow): number {
  const byTotal = Number(b.total) - Number(a.total);
  if (byTotal !== 0) return byTotal;
  return a.user_id < b.user_id ? -1 : a.user_id > b.user_id ? 1 : 0;
}

@Injectable()
export class SupabasePointTransactionRepository implements IPointTransactionRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async create(
    data: TablesInsert<'point_transactions'>,
  ): Promise<PointTransaction> {
    const { data: created, error } = await this.supabase
      .from('point_transactions')
      .insert(data)
      .select()
      .single();

    if (error) {
      // `idx_point_transactions_dedupe` rejecting the insert is not a failure:
      // it means this idempotency key already committed a row, and the caller
      // should return that row. Translated to a typed error here so the service
      // never has to know a Postgres error code — the same seam
      // `SupabaseChatMessageRepository` uses for `chat_messages`.
      if (
        error.code === PG_UNIQUE_VIOLATION &&
        data.chapter_id &&
        data.client_message_id
      ) {
        throw new PointTransactionDuplicateError(
          data.chapter_id,
          data.client_message_id,
        );
      }
      throw new SupabaseQueryError(error);
    }
    return created;
  }

  async findByClientMessageId(
    chapterId: string,
    clientMessageId: string,
  ): Promise<PointTransaction | null> {
    const { data, error } = await this.supabase
      .from('point_transactions')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('client_message_id', clientMessageId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data ?? null;
  }

  async findByUser(
    chapterId: string,
    userId: string,
  ): Promise<PointTransaction[]> {
    // PostgREST caps a response at 1000 rows with no error, and
    // `PointsService.getUserSummary` sums the balance from this list, so a
    // member past 1000 transactions saw a wrong balance. Read by id, not by
    // offset: an award that lands mid-read would shift an offset page and
    // count one row twice. Every row present throughout is read exactly once.
    const rows = await fetchAllById<PointTransaction>((after) => {
      let query = this.supabase
        .from('point_transactions')
        .select('*')
        .eq('chapter_id', chapterId)
        .eq('user_id', userId);
      if (after !== null) query = query.gt('id', after);
      return query.order('id', { ascending: true }).limit(1000);
    });
    return rows.sort(newestFirst);
  }

  /**
   * Paged: PostgREST caps an RPC's result set at `max_rows` exactly as it caps
   * a table read, with a 200 and no error, so a chapter with more scoring
   * members than the cap lost its lowest scorers from the board, and they read
   * as "no standing yet" (#1695).
   *
   * Counted, so a board that fits one page is still one statement: an
   * uncounted read would end on a second, empty request, and a member's first
   * award landing between the two would repeat the lowest scorer. Paged on
   * `user_id`, the key the function groups by, not on its `total desc`: an
   * award moves a total, so a page boundary drawn on totals could skip a member
   * who climbed past it and read another twice. On `user_id` only a member's
   * first or last row in the window can shift a boundary, and the Map keeps a
   * repeated member once. The rank order is then the function's own, `total`
   * descending with `user_id` breaking a tie, applied here. Same terms as
   * `SupabaseReportRepository.findMemberBalances`.
   */
  async leaderboard(
    chapterId: string,
    window: PointsLeaderboardWindow,
  ): Promise<PointsLeaderboardRow[]> {
    const { rows } = await fetchCountedPages<PointsLeaderboardRow>(
      (from, to, withCount) =>
        this.supabase
          .rpc(
            'get_points_leaderboard',
            {
              p_chapter_id: chapterId,
              p_since: window.since ?? null,
              p_until: window.until ?? null,
            },
            withCount ? { count: 'exact' } : undefined,
          )
          .order('user_id', { ascending: true })
          .range(from, to),
      { pageSize: 1000 },
    );
    const byMember = new Map(rows.map((row) => [row.user_id, row]));
    return [...byMember.values()].sort(byRank);
  }

  async findByChapterFiltered(
    chapterId: string,
    options: ListChapterPointTransactionsOptions,
  ): Promise<PointTransaction[]> {
    let q = this.supabase
      .from('point_transactions')
      .select('*')
      .eq('chapter_id', chapterId);

    if (options.userId) {
      q = q.eq('user_id', options.userId);
    }
    if (options.category) {
      q = q.eq('category', options.category);
    }
    if (options.flagged === true) {
      q = q.contains('metadata', { flagged: true });
    } else if (options.flagged === false) {
      q = q.not('metadata', 'cs', '{"flagged":true}');
    }
    if (options.before) {
      q = q.lt('created_at', options.before);
    }

    const { data, error } = await q
      .order('created_at', { ascending: false })
      .limit(options.limit);
    if (error) throw new SupabaseQueryError(error);
    return data || [];
  }

  async countRecentAdjustments(
    adminUserId: string,
    chapterId: string,
    since: Date,
  ): Promise<number> {
    const { count, error } = await this.supabase
      .from('point_transactions')
      .select('id', { count: 'exact', head: true })
      .eq('chapter_id', chapterId)
      .eq('metadata->>adjusted_by', adminUserId)
      .gte('created_at', since.toISOString());
    if (error) throw new SupabaseQueryError(error);
    return count ?? 0;
  }
}
