import { Inject, Injectable } from '@nestjs/common';
import type {
  JoinRequestStatus,
  OpenJoinRequest,
  SchoolCouncil,
} from '#domain/entities/join-request.entity';
import type { IJoinRequestRepository } from '#domain/repositories/join-request.repository.interface';
import type { FrappSupabaseClient } from '../database.types';
import { SUPABASE_CLIENT } from '../supabase.provider';
import { SupabaseQueryError } from '../supabase-query-error';

/** Join requests (#8757). Every write names the council it acts in. */
@Injectable()
export class SupabaseJoinRequestRepository implements IJoinRequestRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async schoolCouncils(
    schoolId: string,
    userId: string,
  ): Promise<SchoolCouncil[]> {
    const { data, error } = await this.supabase.rpc('school_councils', {
      p_school_id: schoolId,
      p_user_id: userId,
    });
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async ask(councilId: string, userId: string): Promise<boolean> {
    const { data, error } = await this.supabase.rpc('ask_to_join', {
      p_chapter_id: councilId,
      p_user_id: userId,
    });
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findOpen(councilId: string): Promise<OpenJoinRequest[]> {
    const { data, error } = await this.supabase.rpc('open_join_requests', {
      p_chapter_id: councilId,
    });
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async decide(
    councilId: string,
    requestId: string,
    answer: { status: Exclude<JoinRequestStatus, 'open'>; decidedBy: string },
  ): Promise<string | null> {
    const { data, error } = await this.supabase
      .from('join_requests')
      .update({
        status: answer.status,
        decided_by: answer.decidedBy,
        decided_at: new Date().toISOString(),
      })
      .eq('id', requestId)
      .eq('chapter_id', councilId)
      .eq('status', 'open')
      .select('user_id')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data?.user_id ?? null;
  }

  async reopen(councilId: string, requestId: string): Promise<void> {
    const { error } = await this.supabase
      .from('join_requests')
      .update({ status: 'open', decided_by: null, decided_at: null })
      .eq('id', requestId)
      .eq('chapter_id', councilId);
    if (error) throw new SupabaseQueryError(error);
  }
}
