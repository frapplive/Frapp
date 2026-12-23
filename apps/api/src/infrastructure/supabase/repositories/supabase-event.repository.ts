import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type {
  FrappSupabaseClient,
  TablesInsert,
  TablesUpdate,
} from '../database.types';
import type {
  ActivityEventReads,
  ActivityEventWindows,
  IEventRepository,
  OccurrenceCarry,
} from '#domain/repositories/event.repository.interface';
import { Event } from '#domain/entities/event.entity';
import type { EventExcuse } from '#domain/entities/event-excuse.entity';
import { createKeyCollision } from '../create-key-collision';
import { SupabaseQueryError } from '../supabase-query-error';
import { readCoveredRows, readOnceShared } from '../request-reads';
import { sharedReadKeys } from '../shared-read-keys';
import { fetchCountedPages } from '../supabase.utils';

@Injectable()
export class SupabaseEventRepository implements IEventRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findById(id: string, chapterId: string): Promise<Event | null> {
    const { data, error } = await this.supabase
      .from('events')
      .select('*')
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  findByChapter(
    chapterId: string,
    window?: { endsAfter: string; startsBefore: string },
  ): Promise<Event[]> {
    if (window) return this.findByChapterQuery(chapterId, window);
    return readOnceShared(sharedReadKeys.chapterEvents(chapterId), () =>
      this.findByChapterQuery(chapterId),
    );
  }

  private async findByChapterQuery(
    chapterId: string,
    window?: { endsAfter: string; startsBefore: string },
  ): Promise<Event[]> {
    // Paged: PostgREST caps a response at 1000 rows with no error, and a chapter's
    // events add up over the years (every occurrence of a series is a row), so
    // the unwindowed list lost its latest events past the cap. `id` breaks a
    // `start_time` tie, so the order is total across pages.
    const { rows } = await fetchCountedPages(
      (from, to, withCount) => {
        let query = this.supabase
          .from('events')
          .select('*', withCount ? { count: 'exact' } : undefined)
          .eq('chapter_id', chapterId);
        if (window) {
          query = query
            .gte('end_time', window.endsAfter)
            .lte('start_time', window.startsBefore);
        }
        return query
          .order('start_time', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to);
      },
      { pageSize: 1000 },
    );
    return rows;
  }

  async findByIds(ids: readonly string[], chapterId: string): Promise<Event[]> {
    if (ids.length === 0) return [];
    return readCoveredRows<Event>(
      sharedReadKeys.eventsById(chapterId),
      'id',
      ids,
      () => this.findByIdsQuery(ids, chapterId),
    );
  }

  private async findByIdsQuery(
    ids: readonly string[],
    chapterId: string,
  ): Promise<Event[]> {
    const { data, error } = await this.supabase
      .from('events')
      .select('*')
      .eq('chapter_id', chapterId)
      .in('id', [...ids]);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async readActivityEvents(
    chapterId: string,
    userId: string,
    windows: ActivityEventWindows,
  ): Promise<ActivityEventReads> {
    const { data, error } = await this.supabase.rpc('activity_event_reads', {
      p_chapter_id: chapterId,
      p_user_id: userId,
      p_invited_ends_after: windows.invited?.endsAfter ?? null,
      p_invited_starts_before: windows.invited?.startsBefore ?? null,
      p_made_ends_after: windows.made?.endsAfter ?? null,
      p_made_limit: windows.made?.limit ?? 0,
      p_ended_ends_after: windows.ended?.endsAfter ?? null,
      p_ended_starts_before: windows.ended?.startsBefore ?? null,
    });
    if (error) throw new SupabaseQueryError(error);
    if (!data) throw new Error('activity_event_reads returned nothing');
    return data;
  }

  async findChildren(parentId: string, chapterId: string): Promise<Event[]> {
    const { data, error } = await this.supabase
      .from('events')
      .select('*')
      .eq('parent_event_id', parentId)
      .eq('chapter_id', chapterId)
      .order('start_time', { ascending: true });
    if (error) throw new SupabaseQueryError(error);
    return data || [];
  }

  async create(data: TablesInsert<'events'>): Promise<Event> {
    const { data: created, error } = await this.supabase
      .from('events')
      .insert(data)
      .select()
      .single();

    if (error) {
      throw (
        createKeyCollision(
          error,
          'events',
          data.chapter_id,
          data.client_message_id,
        ) ?? new SupabaseQueryError(error)
      );
    }
    return created;
  }

  async findByClientMessageId(
    chapterId: string,
    clientMessageId: string,
  ): Promise<Event | null> {
    const { data, error } = await this.supabase
      .from('events')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('client_message_id', clientMessageId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data ?? null;
  }

  /**
   * One array insert: PostgREST sends it as a single `INSERT`, so a series'
   * occurrences land together or not at all (#3235).
   */
  async createMany(rows: TablesInsert<'events'>[]): Promise<Event[]> {
    if (rows.length === 0) return [];

    const { data: created, error } = await this.supabase
      .from('events')
      .insert(rows)
      .select();

    if (error) throw new SupabaseQueryError(error);
    return created ?? [];
  }

  async update(
    id: string,
    chapterId: string,
    data: TablesUpdate<'events'>,
  ): Promise<Event> {
    const { data: updated, error } = await this.supabase
      .from('events')
      .update(data)
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .select()
      .single();

    if (error) throw new SupabaseQueryError(error);
    return updated;
  }

  async updateAtAgendaRevision(
    id: string,
    chapterId: string,
    data: TablesUpdate<'events'>,
    agendaRevision: number,
  ): Promise<Event | null> {
    const { data: updated, error } = await this.supabase
      .from('events')
      .update(data)
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .eq('agenda_revision', agendaRevision)
      .select()
      .maybeSingle();

    if (error) throw new SupabaseQueryError(error);
    return updated;
  }

  async updateMany(
    ids: string[],
    chapterId: string,
    data: TablesUpdate<'events'>,
  ): Promise<Event[]> {
    // PostgREST turns an empty `.in()` list into a match-nothing filter, but the
    // round trip is pure waste and an empty series is the common case.
    if (ids.length === 0) return [];

    const { data: updated, error } = await this.supabase
      .from('events')
      .update(data)
      .in('id', ids)
      .eq('chapter_id', chapterId)
      .select();

    if (error) throw new SupabaseQueryError(error);
    return updated || [];
  }

  async delete(id: string, chapterId: string): Promise<void> {
    const { error } = await this.supabase
      .from('events')
      .delete()
      .eq('id', id)
      .eq('chapter_id', chapterId);

    if (error) throw new SupabaseQueryError(error);
  }

  async deleteMany(ids: string[], chapterId: string): Promise<void> {
    if (ids.length === 0) return;

    const { error } = await this.supabase
      .from('events')
      .delete()
      .in('id', ids)
      .eq('chapter_id', chapterId);

    if (error) throw new SupabaseQueryError(error);
  }

  async deleteReplacedOccurrences(
    ids: string[],
    chapterId: string,
    carry: readonly OccurrenceCarry[],
  ): Promise<EventExcuse[]> {
    if (ids.length === 0) return [];

    const { data, error } = await this.supabase.rpc(
      'delete_replaced_occurrences',
      {
        p_chapter_id: chapterId,
        p_old_ids: ids,
        p_from_ids: carry.map((pair) => pair.from),
        p_to_ids: carry.map((pair) => pair.to),
      },
    );

    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }
}
