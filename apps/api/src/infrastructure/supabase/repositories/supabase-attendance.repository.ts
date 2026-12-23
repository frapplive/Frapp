import { fetchAllPages } from '../supabase.utils';
import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type {
  FrappSupabaseClient,
  TablesInsert,
  TablesUpdate,
} from '../database.types';
import type {
  AttendanceMarkArgs,
  AttendanceMarkHereArgs,
  IAttendanceRepository,
} from '#domain/repositories/attendance.repository.interface';
import type {
  AttendanceMarkWrite,
  EventAttendance,
} from '#domain/entities/event-attendance.entity';
import { SupabaseQueryError } from '../supabase-query-error';
import { chunkIds } from '#domain/utils/chunk-ids';

@Injectable()
export class SupabaseAttendanceRepository implements IAttendanceRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findByEvent(eventId: string): Promise<EventAttendance[]> {
    const { data, error } = await this.supabase
      .from('event_attendance')
      .select('*')
      .eq('event_id', eventId);
    if (error) throw new SupabaseQueryError(error);
    return data || [];
  }

  async findByEventAndUser(
    eventId: string,
    userId: string,
  ): Promise<EventAttendance | null> {
    const { data, error } = await this.supabase
      .from('event_attendance')
      .select('*')
      .eq('event_id', eventId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findByUserForEvents(
    userId: string,
    eventIds: readonly string[],
  ): Promise<EventAttendance[]> {
    const ids = [...new Set(eventIds)];
    const rows: EventAttendance[] = [];
    // In chunks, so a semester of events never builds a request URL past
    // what a proxy in front of PostgREST accepts.
    for (const batch of chunkIds(ids)) {
      const { data, error } = await this.supabase
        .from('event_attendance')
        .select('*')
        .eq('user_id', userId)
        .in('event_id', batch);
      if (error) throw new SupabaseQueryError(error);
      rows.push(...(data ?? []));
    }
    return rows;
  }

  async findByEvents(eventIds: readonly string[]): Promise<EventAttendance[]> {
    const ids = [...new Set(eventIds)];
    const rows: EventAttendance[] = [];
    for (const chunk of chunkIds(ids)) {
      // Paged within the chunk: a row per invited member per event passes
      // the server's row cap in a big chapter, silently (#4792).
      rows.push(
        ...(await fetchAllPages(
          (from, to, withCount) =>
            this.supabase
              .from('event_attendance')
              .select('*', withCount ? { count: 'exact' } : undefined)
              .in('event_id', chunk)
              .order('id', { ascending: true })
              .range(from, to),
          { pageSize: 1000 },
        )),
      );
    }
    return rows;
  }

  async anyStudyMinutes(eventIds: readonly string[]): Promise<boolean> {
    for (const chunk of chunkIds([...new Set(eventIds)])) {
      const { data, error } = await this.supabase
        .from('event_attendance')
        .select('id')
        .in('event_id', chunk)
        .not('study_minutes', 'is', null)
        .limit(1);
      if (error) throw new SupabaseQueryError(error);
      if ((data ?? []).length > 0) return true;
    }
    return false;
  }

  async createMany(
    rows: TablesInsert<'event_attendance'>[],
  ): Promise<EventAttendance[]> {
    if (rows.length === 0) {
      return [];
    }
    const { data, error } = await this.supabase
      .from('event_attendance')
      .insert(rows)
      .select();
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async update(
    id: string,
    data: TablesUpdate<'event_attendance'>,
  ): Promise<EventAttendance> {
    const { data: updated, error } = await this.supabase
      .from('event_attendance')
      .update(data)
      .eq('id', id)
      .select()
      .single();

    if (error) throw new SupabaseQueryError(error);
    return updated;
  }

  async checkInAtomic(
    eventId: string,
    userId: string,
    chapterId: string,
    checkInTime: string,
    pointValue: number,
    eventName: string,
  ): Promise<EventAttendance | null> {
    const { data, error } = await this.supabase.rpc('check_in_event', {
      p_event_id: eventId,
      p_user_id: userId,
      p_chapter_id: chapterId,
      p_check_in_time: checkInTime,
      p_point_value: pointValue,
      p_event_name: eventName,
    });
    if (error) throw new SupabaseQueryError(error);
    const rows = data ?? [];
    return rows.length > 0 ? rows[0] : null;
  }

  async rollCallCheckInAtomic(
    eventId: string,
    userId: string,
    chapterId: string,
    checkInTime: string | null,
    pointValue: number,
    eventName: string,
    checkedInBy: string,
  ): Promise<EventAttendance | null> {
    const { data, error } = await this.supabase.rpc('roll_call_check_in', {
      p_event_id: eventId,
      p_user_id: userId,
      p_chapter_id: chapterId,
      p_check_in_time: checkInTime,
      p_point_value: pointValue,
      p_event_name: eventName,
      p_checked_in_by: checkedInBy,
    });
    if (error) throw new SupabaseQueryError(error);
    const rows = data ?? [];
    return rows.length > 0 ? rows[0] : null;
  }

  async undoRollCallCheckIn(
    eventId: string,
    userId: string,
    chapterId: string,
    eventName: string,
  ): Promise<boolean> {
    const { data, error } = await this.supabase.rpc('undo_roll_call_check_in', {
      p_event_id: eventId,
      p_user_id: userId,
      p_chapter_id: chapterId,
      p_event_name: eventName,
    });
    if (error) throw new SupabaseQueryError(error);
    return data === true;
  }

  async setMarkAtomic(mark: AttendanceMarkArgs): Promise<AttendanceMarkWrite> {
    const { data, error } = await this.supabase.rpc(
      'set_event_attendance_mark',
      {
        p_event_id: mark.eventId,
        p_user_id: mark.userId,
        p_chapter_id: mark.chapterId,
        p_status: mark.status,
        p_marked_by: mark.markedBy,
        p_point_value: mark.pointValue,
        p_event_name: mark.eventName,
        p_check_in_time: mark.checkInTime,
        p_only_unmarked: false,
        p_absent_when_cleared: mark.absentWhenCleared,
        p_keep_others_absent: mark.keepOthersAbsent,
        p_study_minutes: mark.studyMinutes,
      },
    );
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async markHereAtomic(mark: AttendanceMarkHereArgs): Promise<string[]> {
    if (mark.userIds.length === 0) return [];
    const { data, error } = await this.supabase.rpc(
      'mark_event_attendance_here',
      {
        p_event_id: mark.eventId,
        p_user_ids: [...mark.userIds],
        p_chapter_id: mark.chapterId,
        p_marked_by: mark.markedBy,
        p_point_value: mark.pointValue,
        p_event_name: mark.eventName,
        p_check_in_time: mark.checkInTime,
        p_study_minutes: mark.studyMinutes,
      },
    );
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }
}
