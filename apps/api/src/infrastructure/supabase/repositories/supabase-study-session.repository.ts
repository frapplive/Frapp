import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient, TablesInsert } from '../database.types';
import type { IStudySessionRepository } from '#domain/repositories/study.repository.interface';
import type { StudySession } from '#domain/entities/study.entity';
import { SupabaseQueryError } from '../supabase-query-error';

@Injectable()
export class SupabaseStudySessionRepository implements IStudySessionRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findActiveByUserAndChapter(
    userId: string,
    chapterId: string,
  ): Promise<StudySession | null> {
    const { data, error } = await this.supabase
      .from('study_sessions')
      .select('*')
      .eq('user_id', userId)
      .eq('chapter_id', chapterId)
      .eq('status', 'ACTIVE')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findById(id: string, chapterId: string): Promise<StudySession | null> {
    const { data, error } = await this.supabase
      .from('study_sessions')
      .select('*')
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .is('removed_at', null)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findByUserAndChapter(
    userId: string,
    chapterId: string,
  ): Promise<StudySession[]> {
    const { data, error } = await this.supabase
      .from('study_sessions')
      .select('*')
      .eq('user_id', userId)
      .eq('chapter_id', chapterId)
      .is('removed_at', null)
      .order('start_time', { ascending: false });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async create(data: TablesInsert<'study_sessions'>): Promise<StudySession> {
    const { data: created, error } = await this.supabase
      .from('study_sessions')
      .insert(data)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return created;
  }

  async finish(
    id: string,
    chapterId: string,
    finish: { end_time: string; minutes: number },
  ): Promise<StudySession | null> {
    const { data, error } = await this.supabase
      .from('study_sessions')
      .update({
        status: 'COMPLETED',
        end_time: finish.end_time,
        last_heartbeat_at: finish.end_time,
        total_foreground_minutes: finish.minutes,
      })
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .eq('status', 'ACTIVE')
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async remove(
    id: string,
    chapterId: string,
    removal: { removed_by: string; removed_at: string },
  ): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('study_sessions')
      .update(removal)
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .is('removed_at', null)
      .select('id')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data !== null;
  }
}
