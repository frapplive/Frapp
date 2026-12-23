import { Inject, Injectable } from '@nestjs/common';
import { STUDY_TIMER_MAX_MINUTES } from '@repo/validation';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import type {
  IStudyHoursRepository,
  StudyWindow,
} from '#domain/repositories/study.repository.interface';
import type {
  StudyHourRequirement,
  StudyHoursEntry,
  StudyHoursTotals,
  StudyRequirementKind,
} from '#domain/entities/study-hour-requirement.entity';
import { SupabaseQueryError } from '../supabase-query-error';

@Injectable()
export class SupabaseStudyHoursRepository implements IStudyHoursRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async entries(
    chapterId: string,
    window: StudyWindow,
    userIds?: readonly string[],
  ): Promise<StudyHoursEntry[]> {
    if (userIds?.length === 0) return [];
    const { data, error } = await this.supabase.rpc('study_hours_entries', {
      p_chapter_id: chapterId,
      p_from: window.from?.toISOString() ?? null,
      p_to: window.to?.toISOString() ?? null,
      p_user_ids: userIds ? [...userIds] : null,
      p_timer_cap: STUDY_TIMER_MAX_MINUTES,
      p_time_zone: window.timeZone,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async totals(
    chapterId: string,
    window: StudyWindow,
  ): Promise<StudyHoursTotals> {
    const { data, error } = await this.supabase.rpc('study_hours_totals', {
      p_chapter_id: chapterId,
      p_from: window.from?.toISOString() ?? null,
      p_to: window.to?.toISOString() ?? null,
      p_timer_cap: STUDY_TIMER_MAX_MINUTES,
      p_time_zone: window.timeZone,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? { hosted_sessions: 0, members: [] };
  }

  async requirements(
    chapterId: string,
    filter: { userId?: string; week?: string },
  ): Promise<StudyHourRequirement[]> {
    let query = this.supabase
      .from('study_hour_requirements')
      .select('*')
      .eq('chapter_id', chapterId);
    if (filter.userId) query = query.eq('user_id', filter.userId);
    if (filter.week) {
      query = query
        .lte('starts_on', filter.week)
        .or(`ends_on.is.null,ends_on.gt.${filter.week}`)
        .or(`due_on.is.null,due_on.gte.${filter.week}`);
    }
    const { data, error } = await query.order('starts_on', {
      ascending: false,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async setRequirements(
    chapterId: string,
    set: {
      userIds: readonly string[];
      minutes: number;
      kind: StudyRequirementKind;
      dueOn: string | null;
      week: string;
      today: string;
      setBy: string;
    },
  ): Promise<string[]> {
    const { data, error } = await this.supabase.rpc(
      'set_study_hour_requirements',
      {
        p_chapter_id: chapterId,
        p_user_ids: [...set.userIds],
        p_minutes: set.minutes,
        p_kind: set.kind,
        p_due_on: set.dueOn,
        p_week: set.week,
        p_today: set.today,
        p_set_by: set.setBy,
      },
    );
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async endRequirement(
    chapterId: string,
    userId: string,
    week: string,
  ): Promise<boolean> {
    const { data, error } = await this.supabase.rpc(
      'end_study_hour_requirement',
      { p_chapter_id: chapterId, p_user_id: userId, p_week: week },
    );
    if (error) throw new SupabaseQueryError(error);
    return data === true;
  }
}
