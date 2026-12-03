import { Inject, Injectable } from '@nestjs/common';
import type { MeetingActionItemMessageLink } from '#domain/entities/meeting-action-item-message.entity';
import type { IMeetingActionItemMessageRepository } from '#domain/repositories/meeting-action-item-message.repository.interface';
import type { FrappSupabaseClient, TablesInsert } from '../database.types';
import { SUPABASE_CLIENT } from '../supabase.provider';
import { SupabaseQueryError } from '../supabase-query-error';

const UNIQUE_VIOLATION = '23505';

/**
 * `meeting_action_item_messages`. RLS on and no policies: the API's service
 * role is the only reader, so every query filters on `chapter_id`. The
 * primary key `(meeting_id, item_key)` keeps an item to one message.
 */
@Injectable()
export class SupabaseMeetingActionItemMessageRepository implements IMeetingActionItemMessageRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async claim(
    row: Pick<
      MeetingActionItemMessageLink,
      'meeting_id' | 'item_key' | 'chapter_id' | 'sent_by'
    >,
  ): Promise<boolean> {
    const insert: TablesInsert<'meeting_action_item_messages'> = row;
    const { error } = await this.supabase
      .from('meeting_action_item_messages')
      .insert(insert);
    if (!error) return true;
    if (error.code === UNIQUE_VIOLATION) return false;
    throw new SupabaseQueryError(error);
  }

  async setMessage(
    chapterId: string,
    meetingId: string,
    itemKey: string,
    sent: { channel_id: string; message_id: string },
  ): Promise<void> {
    const { error } = await this.supabase
      .from('meeting_action_item_messages')
      .update(sent)
      .eq('chapter_id', chapterId)
      .eq('meeting_id', meetingId)
      .eq('item_key', itemKey);
    if (error) throw new SupabaseQueryError(error);
  }

  async release(
    chapterId: string,
    meetingId: string,
    itemKey: string,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('meeting_action_item_messages')
      .delete()
      .eq('chapter_id', chapterId)
      .eq('meeting_id', meetingId)
      .eq('item_key', itemKey)
      .is('message_id', null);
    if (error) throw new SupabaseQueryError(error);
  }

  async listForMeeting(
    chapterId: string,
    meetingId: string,
  ): Promise<MeetingActionItemMessageLink[]> {
    const { data, error } = await this.supabase
      .from('meeting_action_item_messages')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('meeting_id', meetingId);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }
}
