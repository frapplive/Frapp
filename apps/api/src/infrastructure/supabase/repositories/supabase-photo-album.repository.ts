import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient, TablesInsert } from '../database.types';
import type {
  AddPhotosOptions,
  AlbumUploadObject,
  IPhotoAlbumRepository,
  NewAlbumPhoto,
  PhotoAlbumChanges,
} from '#domain/repositories/photo-album.repository.interface';
import type {
  AddPhotosOutcome,
  AlbumSourceChannel,
  ChannelPhotoAttachment,
  PhotoAlbum,
  PhotoAlbumPhoto,
  PhotoAlbumSummary,
  PullableChatAttachment,
  VisibleAlbumPhoto,
} from '#domain/entities/photo-album.entity';
import { SupabaseQueryError } from '../supabase-query-error';
import { fetchAllPages, inTextList } from '../supabase.utils';
import {
  PG_INSUFFICIENT_PRIVILEGE,
  PG_UNIQUE_VIOLATION,
} from '#domain/constants/postgres-error-codes';
import { chunkByEncodedLength } from '#domain/utils/chunk-ids';

const PAGE_SIZE = 1000;

/**
 * Photos (#6263): `photo_albums`, `photo_album_photos`, and the reads that
 * decide what a member sees (`visible_photo_album_photos`,
 * `photo_album_page`, `photo_album_summaries`, `channel_photo_attachments`,
 * migration `20261226003208`). Every query is scoped to the chapter.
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
    albumId?: string,
  ): Promise<PhotoAlbumSummary[]> {
    const { data, error } = await this.supabase.rpc('photo_album_summaries', {
      p_chapter_id: chapterId,
      p_hidden_user_ids: [...hiddenUserIds],
      p_readable_channel_ids: [...readableChannelIds],
      p_album_id: albumId ?? null,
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
    // Every upload, however many: one the read missed would keep its file.
    const uploads = await fetchAllPages(
      (from, to, withCount) =>
        this.supabase
          .from('photo_album_photos')
          .select(
            'storage_path, preview_storage_path',
            withCount ? { count: 'exact' } : undefined,
          )
          .eq('album_id', id)
          .eq('chapter_id', chapterId)
          .not('storage_path', 'is', null)
          .order('id', { ascending: true })
          .range(from, to),
      { pageSize: PAGE_SIZE },
    );

    const { error } = await this.supabase
      .from('photo_albums')
      .delete()
      .eq('id', id)
      .eq('chapter_id', chapterId);
    if (error) throw new SupabaseQueryError(error);

    return uploads.flatMap((row) =>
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

  async findPhotoPage(
    chapterId: string,
    albumId: string,
    hiddenUserIds: readonly string[],
    readableChannelIds: readonly string[],
    after: { created_at: string; id: string } | null,
    limit: number,
  ): Promise<VisibleAlbumPhoto[]> {
    const { data, error } = await this.supabase.rpc('photo_album_page', {
      p_chapter_id: chapterId,
      p_album_id: albumId,
      p_hidden_user_ids: [...hiddenUserIds],
      p_readable_channel_ids: [...readableChannelIds],
      p_after: after?.created_at ?? null,
      p_after_id: after?.id ?? null,
      p_limit: limit,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async showsPhoto(
    chapterId: string,
    albumId: string,
    photoId: string,
    hiddenUserIds: readonly string[],
    readableChannelIds: readonly string[],
  ): Promise<boolean> {
    const { data, error } = await this.supabase
      .rpc('visible_photo_album_photos', {
        p_chapter_id: chapterId,
        p_album_id: albumId,
        p_hidden_user_ids: [...hiddenUserIds],
        p_readable_channel_ids: [...readableChannelIds],
      })
      .eq('id', photoId);
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }

  async findAlbumChannelIds(
    chapterId: string,
    albumId?: string,
  ): Promise<string[]> {
    const { data, error } = await this.supabase.rpc('photo_album_channel_ids', {
      p_chapter_id: chapterId,
      p_album_id: albumId ?? null,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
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

  async findUploadPathsIn(
    chapterId: string,
    albumId: string,
    paths: readonly string[],
  ): Promise<string[]> {
    const held: string[] = [];
    for (const batch of chunkByEncodedLength([...paths])) {
      const { data, error } = await this.supabase
        .from('photo_album_photos')
        .select('storage_path')
        .eq('album_id', albumId)
        .eq('chapter_id', chapterId)
        .filter('storage_path', 'in', inTextList(batch));
      if (error) throw new SupabaseQueryError(error);
      held.push(...(data ?? []).flatMap((row) => row.storage_path ?? []));
    }
    return held;
  }

  async addPhotos(
    chapterId: string,
    albumId: string,
    addedBy: string,
    photos: readonly NewAlbumPhoto[],
    options: AddPhotosOptions,
  ): Promise<AddPhotosOutcome | 'duplicate'> {
    const { data, error } = await this.supabase.rpc('add_photo_album_photos', {
      p_chapter_id: chapterId,
      p_album_id: albumId,
      p_user_id: addedBy,
      p_photos: [...photos],
      p_max: options.max,
      p_locked_channel_id: options.lockedChannelId,
      p_told: options.toldChannelId !== undefined,
      p_told_channel_id: options.toldChannelId ?? null,
    });
    if (error) {
      if (error.code === PG_UNIQUE_VIOLATION) return 'duplicate';
      throw new SupabaseQueryError(error);
    }
    return data;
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
        'id, content_type, external_url, chat_channels!inner(id, name, chapter_id, type, who_can_see, is_audit_log), chat_messages!chat_message_attachments_message_id_fkey!inner(is_deleted)',
      )
      .in('id', [...ids])
      .eq('chat_channels.chapter_id', chapterId);
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).map((row) => {
      const joined = row as typeof row & {
        chat_channels: AlbumSourceChannel & { id: string };
        chat_messages: { is_deleted: boolean };
      };
      return {
        id: joined.id,
        content_type: joined.content_type,
        external_url: joined.external_url,
        channel: {
          id: joined.chat_channels.id,
          name: joined.chat_channels.name,
          type: joined.chat_channels.type,
          who_can_see: joined.chat_channels.who_can_see,
          is_audit_log: joined.chat_channels.is_audit_log,
        },
        message_is_deleted: joined.chat_messages.is_deleted,
      };
    });
  }

  async findSourceChannels(
    chapterId: string,
  ): Promise<(AlbumSourceChannel & { id: string })[]> {
    const { data, error } = await this.supabase
      .from('chat_channels')
      .select('id, name, type, who_can_see, is_audit_log')
      .eq('chapter_id', chapterId)
      .not('type', 'in', '(DM,GROUP_DM)')
      .order('name', { ascending: true });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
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
