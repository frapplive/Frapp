import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient, TablesInsert } from '../database.types';
import type {
  IMeetingMinutesFileRepository,
  NewMeetingMinutesFile,
} from '#domain/repositories/meeting-minutes-file.repository.interface';
import type { MeetingMinutesFile } from '#domain/entities/meeting.entity';
import { SupabaseQueryError } from '../supabase-query-error';

@Injectable()
export class SupabaseMeetingMinutesFileRepository implements IMeetingMinutesFileRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async find(
    chapterId: string,
    meetingId: string,
  ): Promise<MeetingMinutesFile | null> {
    const { data, error } = await this.supabase
      .from('meeting_minutes_files')
      .select('*')
      .eq('meeting_id', meetingId)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async replace(data: NewMeetingMinutesFile): Promise<{
    saved: MeetingMinutesFile;
    replaced: MeetingMinutesFile | null;
  }> {
    const replaced = await this.find(data.chapter_id, data.meeting_id);
    const row: TablesInsert<'meeting_minutes_files'> = {
      ...data,
      uploaded_at: new Date().toISOString(),
    };
    const { data: saved, error } = await this.supabase
      .from('meeting_minutes_files')
      .upsert(row, { onConflict: 'meeting_id' })
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return {
      saved,
      replaced:
        replaced && replaced.upload_id !== saved.upload_id ? replaced : null,
    };
  }

  async remove(
    chapterId: string,
    meetingId: string,
  ): Promise<MeetingMinutesFile | null> {
    const { data, error } = await this.supabase
      .from('meeting_minutes_files')
      .delete()
      .eq('meeting_id', meetingId)
      .eq('chapter_id', chapterId)
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }
}
