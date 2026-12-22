import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ASK_ATTACH_COPY,
  ASK_PHOTO_MAX_BYTES,
  ASK_PHOTOS_MAX,
  type AskPhotoType,
} from '@repo/validation';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
} from '#domain/adapters/storage.interface';
import type { LanguageModelImage } from '#domain/adapters/language-model.interface';
import {
  ASK_HISTORY_REPOSITORY,
  type AskConversationOwner,
  type IAskHistoryRepository,
} from '#domain/repositories/ask-history.repository.interface';
import { InvalidInputError } from '#domain/errors/domain-error';
import { stripImageMetadata } from '#domain/utils/image-metadata';
import { sniffImageType } from '#domain/utils/image-type';
import { reportCaughtFailure } from '../../../infrastructure/observability/report-caught-failure';

/** The private bucket Ask's photos are uploaded to (`20261219151213_ask_photos.sql`). */
export const ASK_PHOTOS_BUCKET = 'ask-photos';

/** The types the bucket takes, by the extension its path carries. */
const EXTENSION: Record<AskPhotoType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

/**
 * How long a photo no saved chat keeps may stay: long enough for a member to
 * attach one and send it a while later, and for a question to be asked
 * again with it.
 */
const UNKEPT_GRACE_MS = 24 * 60 * 60 * 1000;

/** How long a signed link to a kept photo works: one sitting with a chat. */
const SIGNED_URL_SECONDS = 60 * 60;

const photoFailed = () => new InvalidInputError(ASK_ATTACH_COPY.photoFailed);

/**
 * Photos attached to an Ask question (#8327; Paul, 2026-12-19: "let user
 * send images", kept with the saved chat by his pick).
 *
 * - A photo is uploaded first, to `<chapter>/<user>/<id>.<ext>` in a private
 *   bucket, then named by that path with the question. Only its own member's
 *   paths are read, so a path can't reach another member's photo.
 * - The model sees the photo with that question only.
 * - A saved turn's chat keeps it (`ai_ask_photos`) until the chat goes. A
 *   delete the member makes deletes the objects at once; the hourly sweep
 *   deletes every object no chat keeps once it is a day old.
 */
@Injectable()
export class AskPhotosService {
  private readonly logger = new Logger(AskPhotosService.name);

  constructor(
    @Inject(STORAGE_PROVIDER) private readonly storage: IStorageProvider,
    @Inject(ASK_HISTORY_REPOSITORY)
    private readonly store: IAskHistoryRepository,
  ) {}

  /** A signed URL to upload one photo to, and the path to send it by. */
  async uploadUrl(
    owner: AskConversationOwner,
    contentType: AskPhotoType,
    sizeBytes: number,
  ): Promise<{ upload_url: string; storage_path: string }> {
    const extension = EXTENSION[contentType];
    if (!(sizeBytes > 0 && sizeBytes <= ASK_PHOTO_MAX_BYTES)) {
      throw new InvalidInputError('That photo is too large to attach.');
    }
    const storagePath = `${folderOf(owner)}${randomUUID()}.${extension}`;
    const uploadUrl = await this.storage.getSignedUploadUrl(
      ASK_PHOTOS_BUCKET,
      storagePath,
      contentType,
    );
    return { upload_url: uploadUrl, storage_path: storagePath };
  }

  /**
   * The photos sent with a question, read for the model. Refuses, before the
   * answer starts, a path that isn't this member's or a photo that never
   * arrived or isn't an image.
   */
  async load(
    owner: AskConversationOwner,
    paths: readonly string[],
  ): Promise<LanguageModelImage[]> {
    if (paths.length > ASK_PHOTOS_MAX) throw photoFailed();
    const folder = folderOf(owner);
    if (paths.some((path) => !path.startsWith(folder))) throw photoFailed();
    return Promise.all(
      [...new Set(paths)].map(async (path) => {
        const bytes = await this.storage.downloadFile(ASK_PHOTOS_BUCKET, path);
        const mediaType = bytes ? sniffImageType(bytes) : null;
        if (!bytes || !mediaType || bytes.length > ASK_PHOTO_MAX_BYTES) {
          throw photoFailed();
        }
        // Where a photo was taken never reaches a model (`spec/behavior/ai.md`),
        // and the web app sends some photos up as picked (#8652). So one whose
        // metadata can't be taken out is refused. A GIF goes as it is: no
        // camera writes one, and it has no EXIF block to hold a location.
        const clean =
          mediaType === 'image/gif' ? bytes : stripImageMetadata(bytes)?.bytes;
        if (!clean) throw photoFailed();
        return { mediaType, data: Buffer.from(clean).toString('base64') };
      }),
    );
  }

  /** Keeps a saved turn's photos with its chat. */
  keep(
    owner: AskConversationOwner,
    conversationId: string,
    paths: readonly string[],
  ): Promise<void> {
    return this.store.keepPhotos(
      paths.map((storagePath) => ({ storagePath, conversationId, owner })),
    );
  }

  /** Links the member's own client draws a kept chat's photos from. */
  async links(paths: readonly string[]): Promise<Record<string, string>> {
    if (paths.length === 0) return {};
    try {
      return await this.storage.getSignedDownloadUrls(
        ASK_PHOTOS_BUCKET,
        [...paths],
        SIGNED_URL_SECONDS,
      );
    } catch (error) {
      // The chat still opens; its photos just don't draw this time.
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'ask-photos-sign',
        message: 'Ask photos: kept photos could not be signed',
        error,
      });
      return {};
    }
  }

  /**
   * Runs `remove`, which deletes chats, and deletes the photos they kept at
   * once, rather than leave them for the sweep.
   */
  async removing<T>(
    filter: Parameters<IAskHistoryRepository['photoPathsOf']>[0],
    remove: () => Promise<T>,
  ): Promise<T> {
    const paths = await this.store.photoPathsOf(filter);
    const removed = await remove();
    await this.deleteObjects(paths);
    return removed;
  }

  /**
   * One tick of the sweep: deletes every photo no saved chat keeps once it
   * is a day old. Walks every member's folder; returns how many went.
   */
  async sweep(now: Date): Promise<number> {
    let deleted = 0;
    for (const chapter of await this.storage.listFolders(
      ASK_PHOTOS_BUCKET,
      '',
    )) {
      for (const user of await this.storage.listFolders(
        ASK_PHOTOS_BUCKET,
        chapter,
      )) {
        const objects = await this.storage.listObjects(
          ASK_PHOTOS_BUCKET,
          `${chapter}/${user}`,
        );
        // An object whose age the backend didn't report is left alone: a
        // guess could delete a photo still on its way to a question.
        const old = objects
          .filter(
            (object) =>
              object.createdAt !== null &&
              now.getTime() - object.createdAt.getTime() > UNKEPT_GRACE_MS,
          )
          .map((object) => object.path);
        if (old.length === 0) continue;
        const kept = new Set(await this.store.photoPathsStillKept(old));
        const gone = old.filter((path) => !kept.has(path));
        if (gone.length === 0) continue;
        await this.storage.deleteFiles(ASK_PHOTOS_BUCKET, gone);
        deleted += gone.length;
      }
    }
    return deleted;
  }

  private async deleteObjects(paths: readonly string[]): Promise<void> {
    if (paths.length === 0) return;
    try {
      await this.storage.deleteFiles(ASK_PHOTOS_BUCKET, [...paths]);
    } catch (error) {
      // The sweep deletes them within the day.
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'ask-photos-delete',
        message: 'Ask photos: a deleted chat’s photos are left for the sweep',
        error,
      });
    }
  }
}

/** A member's own folder in the bucket, with its closing slash. */
function folderOf(owner: AskConversationOwner): string {
  return `${owner.chapterId}/${owner.userId}/`;
}
