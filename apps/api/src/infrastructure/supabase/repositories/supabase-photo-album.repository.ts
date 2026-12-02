import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient, TablesInsert } from '../database.types';
import type {
  AlbumUploadObject,
  IPhotoAlbumRepository,
  NewAlbumPhoto,
  PhotoAlbumChanges,
} from '#domain/repositories/photo-album.repository.interface';
import type {
  AlbumSourceChannel,
  ChannelPhotoAttachment,
  PhotoAlbum,
  PhotoAlbumPhoto,
  PhotoAlbumSummary,
  PullableChatAttachment,
  VisibleAlbumPhoto,
} from '#domain/entities/photo-album.entity';
import { SupabaseQueryError } from '../supabase-query-error';
import {
  PG_INSUFFICIENT_PRIVILEGE,
  PG_UNIQUE_VIOLATION,
} from '#domain/constants/postgres-error-codes';

/**
 * Photos (#6263): `photo_albums`, `photo_album_photos`, and the reads that
 * decide what a member sees (`visible_photo_album_photos`,
 * `photo_album_summaries`, `channel_photo_attachments`, migration
 * `20261129223009`). Every query is scoped to the chapter.
 */
@Injectable()
export class SupabasePhotoAlbumRepository implements IPhotoAlbumRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async listSummaries(
    chapterId: string,
    hiddenUserIds: readonly string[],
    readableChannelIds: readonly string[],
  ): Promise<PhotoAlbumSummary[]> {
    const { data, error } = await this.supabase.rpc('photo_album_summaries', {
      p_chapter_id: chapterId,
      p_hidden_user_ids: [...hiddenUserIds],
      p_readable_channel_ids: [...readableChannelIds],
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findById(id: string, chapterId: string): Promise<PhotoAlbum | null> {
    const { data, error } = await this.supabase
      .from('photo_albums')
      .select('*')
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async create(data: {
    chapter_id: string;
    title: string;
    created_by: string;
  }): Promise<PhotoAlbum> {
    const row: TablesInsert<'photo_albums'> = data;
    const { data: created, error } = await this.supabase
      .from('photo_albums')
      .insert(row)
      .select('*')
      .single();
    if (error) throw new SupabaseQueryError(error);
    return created;
  }

  async update(
    id: string,
    chapterId: string,
    changes: PhotoAlbumChanges,
  ): Promise<PhotoAlbum | null> {
    const { data, error } = await this.supabase
      .from('photo_albums')
      .update(changes)
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .select('*')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async delete(id: string, chapterId: string): Promise<AlbumUploadObject[]> {
    const { data: uploads, error: readError } = await this.supabase
      .from('photo_album_photos')
      .select('storage_path, preview_storage_path')
      .eq('album_id', id)
      .eq('chapter_id', chapterId)
      .not('storage_path', 'is', null);
    if (readError) throw new SupabaseQueryError(readError);

    const { error } = await this.supabase
      .from('photo_albums')
      .delete()
      .eq('id', id)
      .eq('chapter_id', chapterId);
    if (error) throw new SupabaseQueryError(error);

    return (uploads ?? []).flatMap((row) =>
      row.storage_path
        ? [
            {
              storage_path: row.storage_path,
              preview_storage_path: row.preview_storage_path,
            },
          ]
        : [],
    );
  }

  async findVisiblePhotos(
    chapterId: string,
    albumId: string,
    hiddenUserIds: readonly string[],
    readableChannelIds: readonly string[],
  ): Promise<VisibleAlbumPhoto[]> {
    const { data, error } = await this.supabase
      .rpc('visible_photo_album_photos', {
        p_chapter_id: chapterId,
        p_album_id: albumId,
        p_hidden_user_ids: [...hiddenUserIds],
        p_readable_channel_ids: [...readableChannelIds],
      })
      .order('created_at', { ascending: true })
      .order('id', { ascending: true });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findLinkedChannelIds(chapterId: string): Promise<string[]> {
    const { data, error } = await this.supabase
      .from('photo_albums')
      .select('channel_id')
      .eq('chapter_id', chapterId)
      .not('channel_id', 'is', null);
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).flatMap((row) =>
      row.channel_id ? [row.channel_id] : [],
    );
  }

  async countPhotos(chapterId: string, albumId: string): Promise<number> {
    const { count, error } = await this.supabase
      .from('photo_album_photos')
      .select('id', { count: 'exact', head: true })
      .eq('album_id', albumId)
      .eq('chapter_id', chapterId);
    if (error) throw new SupabaseQueryError(error);
    return count ?? 0;
  }

  async findPulledAttachmentIds(
    chapterId: string,
    albumId: string,
    attachmentIds: readonly string[],
  ): Promise<string[]> {
    if (attachmentIds.length === 0) return [];
    const { data, error } = await this.supabase
      .from('photo_album_photos')
      .select('chat_attachment_id')
      .eq('album_id', albumId)
      .eq('chapter_id', chapterId)
      .in('chat_attachment_id', [...attachmentIds]);
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).flatMap((row) =>
      row.chat_attachment_id ? [row.chat_attachment_id] : [],
    );
  }

  async insertPhotos(
    chapterId: string,
    albumId: string,
    addedBy: string,
    photos: readonly NewAlbumPhoto[],
  ): Promise<PhotoAlbumPhoto[] | 'duplicate'> {
    if (photos.length === 0) return [];
    const rows: TablesInsert<'photo_album_photos'>[] = photos.map((photo) => ({
      ...photo,
      album_id: albumId,
      chapter_id: chapterId,
      added_by: addedBy,
    }));
    const { data, error } = await this.supabase
      .from('photo_album_photos')
      .insert(rows)
      .select('*');
    if (error) {
      if (error.code === PG_UNIQUE_VIOLATION) return 'duplicate';
      throw new SupabaseQueryError(error);
    }
    return data ?? [];
  }

  async deletePhoto(
    chapterId: string,
    albumId: string,
    photoId: string,
  ): Promise<PhotoAlbumPhoto | null> {
    const { data, error } = await this.supabase
      .from('photo_album_photos')
      .delete()
      .eq('id', photoId)
      .eq('album_id', albumId)
      .eq('chapter_id', chapterId)
      .select('*')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findPullableAttachments(
    chapterId: string,
    ids: readonly string[],
  ): Promise<PullableChatAttachment[]> {
    if (ids.length === 0) return [];
    // Both embeds `!inner` so the chapter filter excludes rows rather than
    // nulling the embed; the message embed names its key, as
    // `SupabaseChatMessageAttachmentRepository.findByMessages` does.
    const { data, error } = await this.supabase
      .from('chat_message_attachments')
      .select(
        'id, content_type, external_url, chat_channels!inner(chapter_id, type, who_can_see, is_audit_log), chat_messages!chat_message_attachments_message_id_fkey!inner(is_deleted)',
      )
      .in('id', [...ids])
      .eq('chat_channels.chapter_id', chapterId);
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).map((row) => {
      const joined = row as typeof row & {
        chat_channels: {
          type: string;
          who_can_see: string[] | null;
          is_audit_log: boolean | null;
        };
        chat_messages: { is_deleted: boolean };
      };
      return {
        id: joined.id,
        content_type: joined.content_type,
        external_url: joined.external_url,
        channel: {
          type: joined.chat_channels.type,
          who_can_see: joined.chat_channels.who_can_see,
          is_audit_log: joined.chat_channels.is_audit_log,
        },
        message_is_deleted: joined.chat_messages.is_deleted,
      };
    });
  }

  async findOpenChannels(
    chapterId: string,
  ): Promise<{ id: string; name: string }[]> {
    const { data, error } = await this.supabase
      .from('chat_channels')
      .select('id, name')
      .eq('chapter_id', chapterId)
      .eq('type', 'PUBLIC')
      .is('who_can_see', null)
      .eq('is_audit_log', false)
      .order('name', { ascending: true });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findChannel(
    chapterId: string,
    channelId: string,
  ): Promise<AlbumSourceChannel | null> {
    const { data, error } = await this.supabase
      .from('chat_channels')
      .select('name, type, who_can_see, is_audit_log')
      .eq('id', channelId)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findChannelAlbum(
    chapterId: string,
    channelId: string,
  ): Promise<PhotoAlbum | null> {
    const { data, error } = await this.supabase
      .from('photo_albums')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('channel_id', channelId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async setChannelAlbum(
    chapterId: string,
    channelId: string,
    follow: boolean,
    title: string,
    userId: string,
  ): Promise<'set' | 'closed'> {
    const { error } = await this.supabase.rpc('set_channel_photo_album', {
      p_chapter_id: chapterId,
      p_channel_id: channelId,
      p_follow: follow,
      p_title: title,
      p_user_id: userId,
    });
    if (error) {
      if (error.code === PG_INSUFFICIENT_PRIVILEGE) return 'closed';
      throw new SupabaseQueryError(error);
    }
    return 'set';
  }

  async findChannelPhotos(
    chapterId: string,
    channelId: string,
    before: { created_at: string; id: string } | null,
    limit: number,
    hiddenUserIds: readonly string[],
  ): Promise<ChannelPhotoAttachment[]> {
    const { data, error } = await this.supabase.rpc(
      'channel_photo_attachments',
      {
        p_chapter_id: chapterId,
        p_channel_id: channelId,
        p_before: before?.created_at ?? null,
        p_before_id: before?.id ?? null,
        p_limit: limit,
        p_hidden_user_ids: [...hiddenUserIds],
      },
    );
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }
}
