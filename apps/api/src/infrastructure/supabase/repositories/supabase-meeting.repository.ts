import { MEETING_TYPES, type MeetingType } from '@repo/validation';
import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type {
  FrappSupabaseClient,
  TablesInsert,
  TablesUpdate,
} from '../database.types';
import type {
  ActivityMinutesReadOptions,
  ActivityMinutesReadRows,
  IMeetingRepository,
  MeetingWrite,
} from '#domain/repositories/meeting.repository.interface';
import {
  LIVE_RECORDING_STALE_MS,
  type DeletedMinutes,
  type Meeting,
  type MeetingLiveRecording,
  type MeetingSummary,
  type MeetingTemplate,
  type MeetingWithoutTranscript,
  type RestoreMinutesOutcome,
  type ReadersTranscriptDue,
} from '#domain/entities/meeting.entity';
import { readCoveredRows } from '../request-reads';
import { sharedReadKeys } from '../shared-read-keys';
import { SupabaseQueryError } from '../supabase-query-error';
import { PG_UNIQUE_VIOLATION } from '#domain/constants/postgres-error-codes';

/** `meetings` without either transcript (#5549, #5949). */
const SUMMARY_COLUMNS =
  'id, chapter_id, event_id, event_name, event_start_time, meeting_type, other_label, status, content, created_by, updated_by, posted_by, posted_at, created_at, updated_at, readers_added';

@Injectable()
export class SupabaseMeetingRepository implements IMeetingRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findById(chapterId: string, id: string): Promise<Meeting | null> {
    const { data, error } = await this.supabase
      .from('meetings')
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
  ): Promise<Meeting[]> {
    if (ids.length === 0) return [];
    const { data, error } = await this.supabase
      .from('meetings')
      .select('*')
      .eq('chapter_id', chapterId)
      .in('id', [...ids]);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findPostedSummaries(
    chapterId: string,
    ids: readonly string[],
  ): Promise<MeetingSummary[]> {
    if (ids.length === 0) return [];
    return readCoveredRows<MeetingSummary>(
      sharedReadKeys.postedMinutes(chapterId),
      'id',
      ids,
      () => this.findPostedSummariesQuery(chapterId, ids),
    );
  }

  private async findPostedSummariesQuery(
    chapterId: string,
    ids: readonly string[],
  ): Promise<MeetingSummary[]> {
    // Every column but `transcript`, and the ids that have one as a second,
    // id-only read: PostgREST can't select "is not null" as a column.
    const [rows, transcribed] = await Promise.all([
      this.supabase
        .from('meetings')
        .select(SUMMARY_COLUMNS)
        .eq('chapter_id', chapterId)
        .eq('status', 'posted')
        .in('id', [...ids]),
      this.supabase
        .from('meetings')
        .select('id')
        .eq('chapter_id', chapterId)
        .eq('status', 'posted')
        .in('id', [...ids])
        .not('whole_transcript', 'is', null),
    ]);
    if (rows.error) throw new SupabaseQueryError(rows.error);
    if (transcribed.error) throw new SupabaseQueryError(transcribed.error);
    return this.toSummaries(rows.data ?? [], transcribed.data ?? []);
  }

  async findByEvent(
    chapterId: string,
    eventId: string,
  ): Promise<Meeting | null> {
    const { data, error } = await this.supabase
      .from('meetings')
      .select('*')
      .eq('event_id', eventId)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findByChapter(
    chapterId: string,
    limit: number,
  ): Promise<MeetingSummary[]> {
    // Every column but `transcript`, and the ids that have one as a second,
    // id-only read with the same total ordering and limit so a tie at the
    // cutoff cannot drop a row's flag.
    const [rows, transcribed] = await Promise.all([
      this.supabase
        .from('meetings')
        .select(SUMMARY_COLUMNS)
        .eq('chapter_id', chapterId)
        .order('event_start_time', { ascending: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .limit(limit),
      this.supabase
        .from('meetings')
        .select('id')
        .eq('chapter_id', chapterId)
        .not('whole_transcript', 'is', null)
        .order('event_start_time', { ascending: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .limit(limit),
    ]);
    if (rows.error) throw new SupabaseQueryError(rows.error);
    if (transcribed.error) throw new SupabaseQueryError(transcribed.error);
    return this.toSummaries(rows.data ?? [], transcribed.data ?? []);
  }

  private toSummaries(
    rows: readonly MeetingWithoutTranscript[],
    transcribed: readonly { id: string }[],
  ): MeetingSummary[] {
    const withTranscript = new Set(transcribed.map((row) => row.id));
    return rows.map((row) => ({
      ...row,
      has_transcript: withTranscript.has(row.id),
    }));
  }

  async findDrafts(chapterId: string, limit: number): Promise<Meeting[]> {
    const { data, error } = await this.supabase
      .from('meetings')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('status', 'draft')
      .not('event_id', 'is', null)
      .order('event_start_time', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findLinkedBetween(after: string, before: string): Promise<Meeting[]> {
    const { data, error } = await this.supabase
      .from('meetings')
      .select('*')
      .eq('status', 'draft')
      .not('event_id', 'is', null)
      .gt('event_linked_at', after)
      .lte('event_linked_at', before)
      .order('event_linked_at', { ascending: true });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async readActivityMinutes(
    chapterId: string,
    userId: string,
    options: ActivityMinutesReadOptions,
  ): Promise<ActivityMinutesReadRows> {
    const { data, error } = await this.supabase.rpc('activity_minutes_reads', {
      p_chapter_id: chapterId,
      p_user_id: userId,
      p_ended_event_ids: [...new Set(options.endedEventIds)],
      p_draft_limit: options.draftLimit,
      p_live_since: options.liveSince,
      p_notes: options.notes,
    });
    if (error) throw new SupabaseQueryError(error);
    if (!data) throw new Error('activity_minutes_reads returned nothing');
    return data;
  }

  async findRecordedIds(
    chapterId: string,
    meetingIds: readonly string[],
  ): Promise<Set<string>> {
    if (meetingIds.length === 0) return new Set();
    const { data, error } = await this.supabase
      .from('meeting_recordings')
      .select('meeting_id')
      .eq('chapter_id', chapterId)
      .in('meeting_id', [...meetingIds])
      .neq('status', 'failed');
    if (error) throw new SupabaseQueryError(error);
    return new Set((data ?? []).map((row) => row.meeting_id));
  }

  async findWithNotesIds(
    chapterId: string,
    meetingIds: readonly string[],
  ): Promise<Set<string>> {
    if (meetingIds.length === 0) return new Set();
    const { data, error } = await this.supabase
      .from('meeting_notes')
      .select('meeting_id')
      .eq('chapter_id', chapterId)
      .in('meeting_id', [...meetingIds])
      .neq('notes', '');
    if (error) throw new SupabaseQueryError(error);
    return new Set((data ?? []).map((row) => row.meeting_id));
  }

  async findLiveRecorders(
    chapterId: string,
    meetingIds: readonly string[],
    seenSince: string,
  ): Promise<Map<string, string>> {
    if (meetingIds.length === 0) return new Map();
    const { data, error } = await this.supabase
      .from('meeting_live_recordings')
      .select('meeting_id, user_id')
      .eq('chapter_id', chapterId)
      .in('meeting_id', [...meetingIds])
      .gte('seen_at', seenSince);
    if (error) throw new SupabaseQueryError(error);
    return new Map((data ?? []).map((row) => [row.meeting_id, row.user_id]));
  }

  async findLiveRecordings(
    chapterId: string,
    seenSince: string,
  ): Promise<MeetingLiveRecording[]> {
    const { data, error } = await this.supabase
      .from('meeting_live_recordings')
      .select('*')
      .eq('chapter_id', chapterId)
      .gte('seen_at', seenSince);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async markLiveRecording(
    chapterId: string,
    meetingId: string,
    userId: string,
    now: string,
    watched = false,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('meeting_live_recordings')
      .upsert(
        {
          meeting_id: meetingId,
          chapter_id: chapterId,
          user_id: userId,
          started_at: now,
          seen_at: now,
          watched,
        },
        { onConflict: 'meeting_id', ignoreDuplicates: true },
      );
    if (error) throw new SupabaseQueryError(error);
    // A row left by a recording that ended without saying so (no beat for
    // the stale window), or by another member's phone, is a new recording:
    // it starts now. A row this phone is still beating keeps its start.
    const cutoff = new Date(
      Date.parse(now) - LIVE_RECORDING_STALE_MS,
    ).toISOString();
    const { error: restartError } = await this.supabase
      .from('meeting_live_recordings')
      .update({
        user_id: userId,
        started_at: now,
        seen_at: now,
        told_paused_at: null,
        watched,
      })
      .eq('chapter_id', chapterId)
      .eq('meeting_id', meetingId)
      .or(`seen_at.lt.${cutoff},user_id.neq.${userId}`);
    if (restartError) throw new SupabaseQueryError(restartError);
    const { error: refreshError } = await this.supabase
      .from('meeting_live_recordings')
      // A beat after a lapse: the phone is back, and the next lapse is told
      // again (#8045).
      .update({ seen_at: now, told_paused_at: null, watched })
      .eq('chapter_id', chapterId)
      .eq('meeting_id', meetingId)
      .eq('user_id', userId);
    if (refreshError) throw new SupabaseQueryError(refreshError);
  }

  async clearLiveRecording(
    chapterId: string,
    meetingId: string,
    userId: string,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('meeting_live_recordings')
      .delete()
      .eq('chapter_id', chapterId)
      .eq('meeting_id', meetingId)
      .eq('user_id', userId);
    if (error) throw new SupabaseQueryError(error);
  }

  async findPostedSince(
    chapterId: string,
    since: string,
    limit: number,
  ): Promise<MeetingWithoutTranscript[]> {
    // Without `transcript`: Ask and the Activity card read these on every
    // open, and neither reads the recording (#5549).
    const { data, error } = await this.supabase
      .from('meetings')
      .select(SUMMARY_COLUMNS)
      .eq('chapter_id', chapterId)
      .eq('status', 'posted')
      .gte('event_start_time', since)
      .order('event_start_time', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findPostedBefore(
    chapterId: string,
    before: string,
    meetingType: MeetingType | null,
    limit: number,
  ): Promise<MeetingWithoutTranscript[]> {
    // Without `transcript`: this runs on every open of an upcoming meeting's
    // agenda, and no reader of earlier minutes reads the recording (#5549).
    let query = this.supabase
      .from('meetings')
      .select(SUMMARY_COLUMNS)
      .eq('chapter_id', chapterId)
      .eq('status', 'posted');
    // Null reads every type but Standards, which isn't one of
    // `MEETING_TYPES`: its minutes never reach AI or another meeting (#5534).
    query =
      meetingType === null
        ? query.in('meeting_type', [...MEETING_TYPES])
        : query.eq('meeting_type', meetingType);
    const { data, error } = await query
      .lt('event_start_time', before)
      .order('event_start_time', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findReadersTranscriptsDue(
    triedBefore: string,
    limit: number,
  ): Promise<ReadersTranscriptDue[]> {
    const { data, error } = await this.supabase
      .from('meetings')
      .select('id, chapter_id, posted_at, posted_by, updated_by, created_by')
      .eq('status', 'posted')
      // A Standards hearing's minutes never reach AI (#5534).
      .in('meeting_type', [...MEETING_TYPES])
      .not('whole_transcript', 'is', null)
      .is('transcript', null)
      .or(`transcript_tried_at.is.null,transcript_tried_at.lt.${triedBefore}`)
      .order('posted_at', { ascending: false })
      .order('id', { ascending: true })
      .limit(limit);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async markReadersTranscriptsTried(
    ids: readonly string[],
    at: string,
  ): Promise<void> {
    if (ids.length === 0) return;
    const { error } = await this.supabase
      .from('meetings')
      .update({ transcript_tried_at: at })
      .in('id', [...ids]);
    if (error) throw new SupabaseQueryError(error);
  }

  async saveReadersTranscript(
    chapterId: string,
    id: string,
    postedAt: string,
    text: string,
  ): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('meetings')
      .update({ transcript: text })
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .eq('status', 'posted')
      .eq('posted_at', postedAt)
      .is('transcript', null)
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }

  async create(data: TablesInsert<'meetings'>): Promise<Meeting | null> {
    const { data: created, error } = await this.supabase
      .from('meetings')
      .insert(data)
      .select()
      .single();
    if (error) {
      if (error.code === PG_UNIQUE_VIOLATION) return null;
      throw new SupabaseQueryError(error);
    }
    return created;
  }

  async update(
    chapterId: string,
    id: string,
    expectedUpdatedAt: string,
    data: MeetingWrite,
  ): Promise<Meeting | null> {
    const patch: TablesUpdate<'meetings'> = data;
    const { data: updated, error } = await this.supabase
      .from('meetings')
      .update(patch)
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .eq('updated_at', expectedUpdatedAt)
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return updated;
  }

  async delete(
    chapterId: string,
    id: string,
    deletedBy: string,
  ): Promise<boolean> {
    const { data, error } = await this.supabase.rpc('delete_minutes', {
      p_chapter_id: chapterId,
      p_meeting_id: id,
      p_deleted_by: deletedBy,
    });
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async restoreDeleted(
    chapterId: string,
    id: string,
    restoredBy: string,
    deletedSince: string,
  ): Promise<RestoreMinutesOutcome> {
    const { data, error } = await this.supabase.rpc('restore_minutes', {
      p_chapter_id: chapterId,
      p_meeting_id: id,
      p_restored_by: restoredBy,
      p_deleted_since: deletedSince,
    });
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async settleDeletedBefore(
    before: string,
  ): Promise<Pick<DeletedMinutes, 'chapter_id' | 'meeting_id'>[]> {
    const { data, error } = await this.supabase
      .from('deleted_minutes')
      .update({ held: null })
      .lte('deleted_at', before)
      .select('chapter_id, meeting_id');
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async dropDeleted(chapterId: string, id: string): Promise<void> {
    const { error } = await this.supabase
      .from('deleted_minutes')
      .delete()
      .eq('meeting_id', id)
      .eq('chapter_id', chapterId);
    if (error) throw new SupabaseQueryError(error);
  }

  async findTemplate(chapterId: string): Promise<MeetingTemplate | null> {
    const { data, error } = await this.supabase
      .from('meeting_templates')
      .select('*')
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async upsertTemplate(
    chapterId: string,
    sections: string[],
    updatedBy: string,
  ): Promise<MeetingTemplate> {
    const row: TablesInsert<'meeting_templates'> = {
      chapter_id: chapterId,
      sections,
      updated_by: updatedBy,
    };
    const { data, error } = await this.supabase
      .from('meeting_templates')
      .upsert(row, { onConflict: 'chapter_id' })
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }
}
