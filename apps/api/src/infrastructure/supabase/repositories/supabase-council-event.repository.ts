import { Inject, Injectable } from '@nestjs/common';
import type {
  ChapterCouncilEvent,
  CouncilCheckInResult,
  CouncilEvent,
  CouncilEventCount,
  CouncilEventGoing,
  CouncilEventPerson,
  CouncilRoleHolder,
} from '#domain/entities/council-event.entity';
import type {
  CouncilEventFields,
  ICouncilEventRepository,
} from '#domain/repositories/council-event.repository.interface';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';

/** Council events (#8909); what keys each read is the interface's. */
@Injectable()
export class SupabaseCouncilEventRepository implements ICouncilEventRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findByCouncil(councilId: string): Promise<CouncilEvent[]> {
    const { data, error } = await this.supabase
      .from('council_events')
      .select('*')
      .eq('council_id', councilId)
      .order('starts_at', { ascending: false });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findForCouncil(
    councilId: string,
    id: string,
  ): Promise<CouncilEvent | null> {
    const { data, error } = await this.supabase
      .from('council_events')
      .select('*')
      .eq('council_id', councilId)
      .eq('id', id)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async create(
    row: CouncilEventFields & { council_id: string; created_by: string },
  ): Promise<CouncilEvent> {
    const { data, error } = await this.supabase
      .from('council_events')
      .insert(row)
      .select('*')
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async update(
    councilId: string,
    id: string,
    changes: Partial<
      CouncilEventFields &
        Pick<CouncilEvent, 'check_in_until' | 'check_in_opened_at'>
    >,
  ): Promise<CouncilEvent | null> {
    const { data, error } = await this.supabase
      .from('council_events')
      .update({ ...changes, updated_at: new Date().toISOString() })
      .eq('council_id', councilId)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async extendOpenCheckIn(
    councilId: string,
    id: string,
    until: string,
  ): Promise<CouncilEvent | null> {
    const { data, error } = await this.supabase
      .from('council_events')
      .update({ check_in_until: until })
      .eq('council_id', councilId)
      .eq('id', id)
      .gt('check_in_until', new Date().toISOString())
      .select('*')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async delete(councilId: string, id: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('council_events')
      .delete()
      .eq('council_id', councilId)
      .eq('id', id)
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }

  async removeTyped(eventId: string, checkInId: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('council_event_check_ins')
      .delete()
      .eq('event_id', eventId)
      .eq('id', checkInId)
      .is('user_id', null)
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }

  async counts(
    eventIds: string[],
    chapterId?: string,
  ): Promise<CouncilEventCount[]> {
    if (eventIds.length === 0) return [];
    const { data, error } = await this.supabase.rpc('council_event_counts', {
      p_event_ids: eventIds,
      p_chapter_id: chapterId ?? null,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async sheet(
    eventId: string,
    chapterId?: string,
  ): Promise<CouncilEventPerson[]> {
    const { data, error } = await this.supabase.rpc('council_event_sheet', {
      p_event_id: eventId,
      p_chapter_id: chapterId ?? null,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findForChapter(
    chapterId: string,
    userId: string,
    filter: { eventId?: string; since?: string } = {},
  ): Promise<ChapterCouncilEvent[]> {
    const { data, error } = await this.supabase.rpc('chapter_council_events', {
      p_chapter_id: chapterId,
      p_user_id: userId,
      p_event_id: filter.eventId ?? null,
      p_since: filter.since ?? null,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async going(
    chapterId: string,
    eventId: string,
  ): Promise<CouncilEventGoing[]> {
    const { data, error } = await this.supabase
      .from('council_event_going')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('event_id', eventId)
      .order('created_at');
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async addGoing(
    chapterId: string,
    eventId: string,
    userIds: string[],
    pickedBy: string,
  ): Promise<void> {
    // Picked again after saying they can't: they're asked again.
    const { error } = await this.supabase.from('council_event_going').upsert(
      userIds.map((user_id) => ({
        event_id: eventId,
        chapter_id: chapterId,
        user_id,
        picked_by: pickedBy,
        cant: false,
      })),
      { onConflict: 'event_id,chapter_id,user_id' },
    );
    if (error) throw new SupabaseQueryError(error);
  }

  async removeGoing(
    chapterId: string,
    eventId: string,
    userId: string,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('council_event_going')
      .delete()
      .eq('chapter_id', chapterId)
      .eq('event_id', eventId)
      .eq('user_id', userId);
    if (error) throw new SupabaseQueryError(error);
  }

  async setCant(
    chapterId: string,
    eventId: string,
    userId: string,
    cant: boolean,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('council_event_going')
      .update({ cant })
      .eq('chapter_id', chapterId)
      .eq('event_id', eventId)
      .eq('user_id', userId);
    if (error) throw new SupabaseQueryError(error);
  }

  async roleHolders(
    chapterId: string,
    labels: string[],
  ): Promise<CouncilRoleHolder[]> {
    if (labels.length === 0) return [];
    const { data, error } = await this.supabase.rpc('council_role_holders', {
      p_chapter_id: chapterId,
      p_labels: labels,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async setRoleHolder(
    chapterId: string,
    label: string,
    userId: string | null,
    setBy: string,
  ): Promise<void> {
    const { error } = await this.supabase.rpc('set_chapter_council_role', {
      p_chapter_id: chapterId,
      p_label: label,
      p_user_id: userId,
      p_set_by: setBy,
    });
    if (error) throw new SupabaseQueryError(error);
  }

  async findById(id: string): Promise<CouncilEvent | null> {
    const { data, error } = await this.supabase
      .from('council_events')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findByScreenKey(key: string): Promise<CouncilEvent | null> {
    const { data, error } = await this.supabase
      .from('council_events')
      .select('*')
      .eq('screen_key', key)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async checkIn(input: {
    eventId: string;
    chapterId: string;
    userId: string | null;
    name: string | null;
    role: string | null;
  }): Promise<CouncilCheckInResult> {
    const { data, error } = await this.supabase.rpc('council_event_check_in', {
      p_event_id: input.eventId,
      p_chapter_id: input.chapterId,
      p_user_id: input.userId,
      p_name: input.name,
      p_role: input.role,
    });
    if (error) throw new SupabaseQueryError(error);
    return data;
  }
}
