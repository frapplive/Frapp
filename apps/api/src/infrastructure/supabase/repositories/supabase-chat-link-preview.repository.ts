import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import {
  MAX_LINK_PREVIEW_ATTEMPTS,
  type GoneLinkPreview,
  type IChatLinkPreviewRepository,
  type LinkPreviewCandidate,
  type LinkPreviewFinish,
  type LinkPreviewImageRow,
} from '#domain/repositories/chat-link-preview.repository.interface';
import type { ChatLinkPreview } from '#domain/entities/chat.entity';
import { SupabaseQueryError } from '../supabase-query-error';
import { readCoveredRows } from '../request-reads';
import { sharedReadKeys } from '../shared-read-keys';

const CANDIDATE_COLUMNS =
  'message_id, chapter_id, channel_id, url, attempts, video_url';

/**
 * `chat_link_previews` and the card on `chat_messages` (#4806). The table has
 * RLS on and no policies: the API's service role is the only reader. The
 * sweep's reads and claim walk every chapter by design; every other query
 * filters on `chapter_id`. The two writes that touch `chat_messages` go
 * through the migration's functions, each in one transaction.
 */
@Injectable()
export class SupabaseChatLinkPreviewRepository implements IChatLinkPreviewRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findPending(options: {
    since: string;
    retryBefore: string;
    limit: number;
  }): Promise<LinkPreviewCandidate[]> {
    const { data, error } = await this.supabase
      .from('chat_link_previews')
      .select(CANDIDATE_COLUMNS)
      .eq('state', 'pending')
      .lte('attempts', MAX_LINK_PREVIEW_ATTEMPTS)
      .gt('created_at', options.since)
      .or(`checked_at.is.null,checked_at.lt.${options.retryBefore}`)
      .order('created_at', { ascending: false })
      .limit(options.limit);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async claim(row: LinkPreviewCandidate): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('chat_link_previews')
      .update({
        attempts: row.attempts + 1,
        checked_at: new Date().toISOString(),
      })
      .eq('chapter_id', row.chapter_id)
      .eq('message_id', row.message_id)
      .eq('attempts', row.attempts)
      .eq('url', row.url)
      .eq('state', 'pending')
      .select('message_id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }

  async noteVideo(row: LinkPreviewCandidate, videoUrl: string): Promise<void> {
    const { error } = await this.supabase
      .from('chat_link_previews')
      .update({ video_url: videoUrl })
      .eq('chapter_id', row.chapter_id)
      .eq('message_id', row.message_id)
      .eq('attempts', row.attempts)
      .eq('url', row.url)
      .eq('state', 'pending');
    if (error) throw new SupabaseQueryError(error);
  }

  async finish(
    row: LinkPreviewCandidate,
    preview: ChatLinkPreview | null,
    imagePath: string | null,
  ): Promise<LinkPreviewFinish> {
    const { data, error } = await this.supabase.rpc(
      'chat_link_preview_finish',
      {
        p_message_id: row.message_id,
        p_url: row.url,
        p_attempts: row.attempts,
        p_preview: preview,
        p_image_path: imagePath,
      },
    );
    if (error) throw new SupabaseQueryError(error);
    const answer = (data ?? [])[0];
    return {
      stored: answer?.stored === true,
      replacedImagePath: answer?.replaced_image_path ?? null,
    };
  }

  async findGone(limit: number): Promise<GoneLinkPreview[]> {
    const { data, error } = await this.supabase
      .from('chat_link_previews')
      .select('message_id, chapter_id, image_path')
      .eq('state', 'gone')
      .order('created_at', { ascending: true })
      .limit(limit);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async deleteGone(chapterId: string, messageId: string): Promise<void> {
    const { error } = await this.supabase
      .from('chat_link_previews')
      .delete()
      .eq('chapter_id', chapterId)
      .eq('message_id', messageId)
      .eq('state', 'gone');
    if (error) throw new SupabaseQueryError(error);
  }

  async findImages(
    chapterId: string,
    channelId: string,
    messageIds: string[],
  ): Promise<LinkPreviewImageRow[]> {
    if (messageIds.length === 0) return [];
    return readCoveredRows(
      sharedReadKeys.messageLinkImages(channelId),
      'message_id',
      messageIds,
      () => this.findImagesQuery(chapterId, channelId, messageIds),
    );
  }

  private async findImagesQuery(
    chapterId: string,
    channelId: string,
    messageIds: string[],
  ): Promise<LinkPreviewImageRow[]> {
    const { data, error } = await this.supabase
      .from('chat_link_previews')
      .select(
        'message_id, image_path, chat_messages!chat_link_previews_message_id_fkey!inner(sender_id, is_deleted)',
      )
      .eq('chapter_id', chapterId)
      .eq('channel_id', channelId)
      .eq('state', 'done')
      .not('image_path', 'is', null)
      .in('message_id', messageIds)
      .eq('chat_messages.is_deleted', false);
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).flatMap((row) => {
      const { chat_messages: message } = row as typeof row & {
        chat_messages: { sender_id: string | null };
      };
      return row.image_path
        ? [
            {
              message_id: row.message_id,
              image_path: row.image_path,
              sender_id: message.sender_id,
            },
          ]
        : [];
    });
  }

  async findCards(
    chapterId: string,
    messageIds: string[],
  ): Promise<ReadonlyMap<string, ChatLinkPreview>> {
    if (messageIds.length === 0) return new Map();
    // chat_messages has no chapter_id: the channel's scopes it.
    const { data, error } = await this.supabase
      .from('chat_messages')
      .select(
        'id, link_preview, chat_channels!chat_messages_channel_id_fkey!inner(chapter_id)',
      )
      .in('id', messageIds)
      .eq('chat_channels.chapter_id', chapterId)
      .eq('is_deleted', false)
      .not('link_preview', 'is', null);
    if (error) throw new SupabaseQueryError(error);
    return new Map(
      (data ?? []).flatMap((row): [string, ChatLinkPreview][] =>
        row.link_preview ? [[row.id, row.link_preview]] : [],
      ),
    );
  }

  async remove(chapterId: string, messageId: string): Promise<boolean> {
    const { data, error } = await this.supabase.rpc(
      'chat_link_preview_remove',
      { p_chapter_id: chapterId, p_message_id: messageId },
    );
    if (error) throw new SupabaseQueryError(error);
    return data === true;
  }
}
