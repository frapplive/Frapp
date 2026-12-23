import type { CouncilType } from '@repo/validation';
import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type {
  FrappSupabaseClient,
  TablesInsert,
  TablesUpdate,
} from '../database.types';
import {
  type ChapterBirthdayChannel,
  type ChapterRecapPushTarget,
  IChapterRepository,
  type AppliedSubscriptionWebhook,
  type SubscriptionWebhookPatch,
} from '#domain/repositories/chapter.repository.interface';
import { Chapter } from '#domain/entities/chapter.entity';
import { SupabaseQueryError } from '../supabase-query-error';
import { readOnceShared } from '../request-reads';
import { sharedReadKeys } from '../shared-read-keys';
import { fetchAllPages } from '../supabase.utils';
import { forgetRequestContext } from '../request-context-cache';

/**
 * Rows per page of the birthday sweep's chapter list (#4959), and of the
 * weekly recap push's (#4985).
 */
const BIRTHDAY_CHANNEL_PAGE = 500;

@Injectable()
export class SupabaseChapterRepository implements IChapterRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  /** Shared inside a bootstrap's sections (`readOnceShared`, #5755). */
  findById(id: string): Promise<Chapter | null> {
    return readOnceShared(sharedReadKeys.chapter(id), () =>
      this.findByIdQuery(id),
    );
  }

  private async findByIdQuery(id: string): Promise<Chapter | null> {
    const { data, error } = await this.supabase
      .from('chapters')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async isAnalyticsOptedOut(id: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('chapters')
      .select('analytics_opt_out, synthetic')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    // A synthetic chapter (#7640) is opted out whatever its column says; the
    // database refuses one that isn't, and this holds if that ever changes.
    return (data?.analytics_opt_out ?? false) || (data?.synthetic ?? false);
  }

  async findCouncilBySchoolAndType(
    schoolId: string,
    councilType: CouncilType,
  ): Promise<{ id: string } | null> {
    const { data, error } = await this.supabase
      .from('chapters')
      .select('id')
      .eq('kind', 'council')
      .eq('council_school_id', schoolId)
      .eq('council_type', councilType)
      .limit(1)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findByIds(ids: string[]): Promise<Chapter[]> {
    if (!ids.length) return [];
    // A member of one chapter asks for exactly that chapter, the row
    // `findById` reads; going through it lets a bootstrap's sections share
    // the one read (#5755).
    if (ids.length === 1) {
      const chapter = await this.findById(ids[0]);
      return chapter ? [chapter] : [];
    }
    return readOnceShared(sharedReadKeys.chapters(ids), async () => {
      const { data, error } = await this.supabase
        .from('chapters')
        .select('*')
        .in('id', ids);
      if (error) throw new SupabaseQueryError(error);
      return data ?? [];
    });
  }

  async findStartedByUserSince(
    userId: string,
    since: Date,
  ): Promise<Chapter[]> {
    const { data, error } = await this.supabase
      .from('chapters')
      .select('*')
      .eq('legal_accepted_by', userId)
      .gte('created_at', since.toISOString())
      .order('created_at', { ascending: true });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findByDirectoryId(directoryId: string): Promise<Chapter | null> {
    const { data, error } = await this.supabase
      .from('chapters')
      .select('*')
      .eq('directory_id', directoryId)
      .eq('synthetic', false)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findForRecapPush(): Promise<ChapterRecapPushTarget[]> {
    const rows = await fetchAllPages(
      (from, to, withCount) =>
        this.supabase
          .from('chapters')
          .select(
            'id, name, enabled_modules',
            withCount ? { count: 'exact' } : undefined,
          )
          .neq('subscription_status', 'canceled')
          // The recap is a chapter's week in Activity, which serves the
          // chapter kind only (#5933): a council has nothing to recap.
          .eq('kind', 'chapter')
          .eq('synthetic', false)
          .order('id', { ascending: true })
          .range(from, to),
      { pageSize: BIRTHDAY_CHANNEL_PAGE },
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      enabled_modules: row.enabled_modules ?? null,
    }));
  }

  async findWithBirthdayChannel(): Promise<ChapterBirthdayChannel[]> {
    const rows = await fetchAllPages(
      (from, to, withCount) =>
        this.supabase
          .from('chapters')
          .select(
            'id, birthday_channel_id, subscription_status, past_due_since',
            withCount ? { count: 'exact' } : undefined,
          )
          .not('birthday_channel_id', 'is', null)
          .eq('synthetic', false)
          .order('id', { ascending: true })
          .range(from, to),
      { pageSize: BIRTHDAY_CHANNEL_PAGE },
    );
    const chapters: ChapterBirthdayChannel[] = [];
    for (const row of rows) {
      if (!row.birthday_channel_id) continue;
      chapters.push({
        id: row.id,
        birthday_channel_id: row.birthday_channel_id,
        subscription_status: row.subscription_status,
        past_due_since: row.past_due_since,
      });
    }
    return chapters;
  }

  async findBySubscriptionId(subscriptionId: string): Promise<Chapter | null> {
    const { data, error } = await this.supabase
      .from('chapters')
      .select('*')
      .eq('subscription_id', subscriptionId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findByCustomerId(customerId: string): Promise<Chapter | null> {
    // `stripe_customer_id text unique` (initial schema), so `maybeSingle` cannot
    // hit the multiple-rows error here.
    const { data, error } = await this.supabase
      .from('chapters')
      .select('*')
      .eq('stripe_customer_id', customerId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async claimSubscriptionId(
    chapterId: string,
    subscriptionId: string,
    expectedSubscriptionId: string | null,
  ): Promise<Chapter | null> {
    const patch: TablesUpdate<'chapters'> = {
      subscription_id: subscriptionId,
    };

    // Pin the stored id we read, plus refuse to steal a live subscription.
    // Two `.neq` filters rather than `NOT IN`: the tenant-scope harness (and
    // PostgREST) AND them, and `incomplete`/`canceled` pass both. Same live
    // pair `createCheckoutSession` refuses to reopen.
    let query = this.supabase
      .from('chapters')
      .update(patch)
      .eq('id', chapterId)
      .neq('subscription_status', 'active')
      .neq('subscription_status', 'past_due');

    query =
      expectedSubscriptionId === null
        ? query.is('subscription_id', null)
        : query.eq('subscription_id', expectedSubscriptionId);

    const { data, error } = await query.select('*');
    if (error) throw new SupabaseQueryError(error);
    return Array.isArray(data) && data.length > 0 ? data[0] : null;
  }

  async applySubscriptionWebhook(
    chapterId: string,
    eventAt: string,
    patch: SubscriptionWebhookPatch,
  ): Promise<AppliedSubscriptionWebhook | null> {
    const { data, error } = await this.supabase.rpc(
      'apply_subscription_webhook',
      {
        p_chapter_id: chapterId,
        p_event_at: eventAt,
        p_patch: patch,
      },
    );
    if (error) throw new SupabaseQueryError(error);
    forgetRequestContext(chapterId);
    const rows = data ?? [];
    if (rows.length === 0) return null;
    const row = rows[0];
    if (!row.applied || typeof row.applied !== 'object') {
      throw new Error(
        'apply_subscription_webhook returned a row without an applied chapter',
      );
    }
    return {
      ...row.applied,
      previous_subscription_status: row.previous_subscription_status,
    };
  }

  async deleteUnopened(id: string): Promise<boolean> {
    const [members, messages] = await Promise.all([
      this.supabase.from('members').select('id').eq('chapter_id', id).limit(1),
      this.supabase
        .from('chat_messages')
        .select(
          'id, chat_channels!chat_messages_channel_id_fkey!inner(chapter_id)',
        )
        .eq('chat_channels.chapter_id', id)
        .limit(1),
    ]);
    if (members.error) throw new SupabaseQueryError(members.error);
    if (messages.error) throw new SupabaseQueryError(messages.error);
    if (members.data.length > 0 || messages.data.length > 0) return false;

    // An address outlives its chapter so an old link never lands in another
    // one (ADR-27). Nobody ever had a link to this one, and kept, it would
    // make the founder's next try `…-2` for good.
    const slugs = await this.supabase
      .from('tenant_slugs')
      .delete()
      .eq('chapter_id', id);
    if (slugs.error) throw new SupabaseQueryError(slugs.error);

    const { error } = await this.supabase
      .from('chapters')
      .delete()
      .eq('id', id);
    if (error) throw new SupabaseQueryError(error);
    forgetRequestContext(id);
    return true;
  }

  async create(chapterData: TablesInsert<'chapters'>): Promise<Chapter> {
    const { data, error } = await this.supabase
      .from('chapters')
      .insert(chapterData)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async update(
    id: string,
    chapterData: TablesUpdate<'chapters'>,
  ): Promise<Chapter> {
    const { data, error } = await this.supabase
      .from('chapters')
      .update(chapterData)
      .eq('id', id)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    forgetRequestContext(id);
    return data;
  }

  async updatePaletteIfSeedUnchanged(
    chapterId: string,
    palette: TablesUpdate<'chapters'>,
    seedAccent: string | undefined,
  ): Promise<boolean> {
    const update = this.supabase
      .from('chapters')
      .update(palette)
      .eq('id', chapterId);
    const guarded =
      typeof seedAccent === 'string'
        ? update.eq('branding->colors->>accent', seedAccent)
        : update.is('branding->colors->>accent', null);
    const { data, error } = await guarded.select('id');
    if (error) throw new SupabaseQueryError(error);
    return (data?.length ?? 0) > 0;
  }
}
