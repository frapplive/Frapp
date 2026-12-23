import { Inject, Injectable, Logger } from '@nestjs/common';
import { TASK_REPOSITORY } from '#domain/repositories/task.repository.interface';
import type { ITaskRepository } from '#domain/repositories/task.repository.interface';
import type {
  Task,
  TaskPhoto,
  TaskPhotoKind,
  TaskView,
} from '#domain/entities/task.entity';
import { TASK_PHOTOS_MAX, TASK_PHOTO_LINK_SECONDS } from '@repo/validation';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
} from '#domain/adapters/storage.interface';
import {
  assertUploadedPathUnder,
  assertUploadRequestAllowed,
  memberUploadPrefix,
  mintChapterUpload,
} from './chapter-upload';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { stripUploadedPhotoMetadata } from './uploaded-photo-metadata';
import { InvalidInputError, NotFoundError } from '#domain/errors/domain-error';

/** Task photos' private bucket (#4565). */
const TASKS_BUCKET = 'tasks';

/**
 * Folder holding one chapter's task photos, trailing slash included. Lowercased
 * for the same reason as the service-proof prefix: storage prefix math is
 * exact-case while the guard's uuid check is not.
 */
function taskPhotoPrefix(chapterId: string): string {
  return `chapters/${chapterId.toLowerCase()}/tasks/`;
}

/**
 * A task's photos (#4565, #4635): the upload ticket, the checks on a path a
 * write sends, the short-lived links a read carries, and letting go of the
 * stored files once no task holds them.
 */
@Injectable()
export class TaskPhotoService {
  private readonly logger = new Logger(TaskPhotoService.name);

  constructor(
    @Inject(TASK_REPOSITORY) private readonly taskRepo: ITaskRepository,
    @Inject(STORAGE_PROVIDER)
    private readonly storageProvider: IStorageProvider,
  ) {}

  /**
   * A signed upload URL for a task photo (#4565), in the uploader's own
   * folder of the chapter's `tasks/` prefix (#6337): the service-hours proof
   * flow, photos only. The same URL serves a reference photo and a proof
   * photo; the write that attaches it decides which, and checks the path
   * again there.
   */
  async requestPhotoUploadUrl(input: {
    chapterId: string;
    /** The uploader; the path is minted in their own folder. */
    userId: string;
    filename: string;
    contentType: string;
    sizeBytes?: number;
  }): Promise<{ signedUrl: string; storagePath: string }> {
    assertUploadRequestAllowed('task_photo', input);
    const ticket = await mintChapterUpload(
      this.storageProvider,
      TASKS_BUCKET,
      memberUploadPrefix(taskPhotoPrefix(input.chapterId), input.userId),
      input,
    );
    return { signedUrl: ticket.signedUrl, storagePath: ticket.storagePath };
  }

  /**
   * A client-sent photo path, checked like service proof before it is kept:
   * in the caller's own folder (#6337), so a member who learns another
   * member's uploaded but unsaved path can't attach it to a task they can
   * write, then read it or delete it with that task. Photos saved before
   * paths had a member folder are held paths, which `checkedPhotoPaths`
   * keeps without this check.
   */
  private async claimPhotoPath(
    chapterId: string,
    userId: string,
    path: string,
    field: string,
  ): Promise<void> {
    await assertUploadedPathUnder(
      this.storageProvider,
      TASKS_BUCKET,
      memberUploadPrefix(taskPhotoPrefix(chapterId), userId),
      path,
      {
        field,
        outsidePrefix: `${field} must be a photo you uploaded in this chapter`,
        missing: `${field} does not reference an uploaded photo`,
      },
    );
    if (await this.taskRepo.isPhotoPathInUse(chapterId, path)) {
      throw new InvalidInputError(
        `${field} is already attached to a task; upload the photo again`,
      );
    }
    // The member's own unattached upload, so it is theirs to rewrite: the
    // photo is attached without the place it was taken (#6470).
    await stripUploadedPhotoMetadata(this.storageProvider, TASKS_BUCKET, path);
  }

  /**
   * Client-sent photo paths for one kind (#4635): trimmed, duplicates
   * dropped, at most `TASK_PHOTOS_MAX`, and each new one checked like service
   * proof, as `userId`'s own upload. `held` are paths this task already holds
   * for the kind, which stay without a second check: they were checked when
   * saved, may be another officer's upload, and may predate member folders.
   */
  async checkedPhotoPaths(
    chapterId: string,
    userId: string,
    paths: string[],
    field: string,
    held: ReadonlySet<string> = new Set(),
  ): Promise<string[]> {
    const unique = [
      ...new Set(paths.map((path) => path.trim()).filter(Boolean)),
    ];
    if (unique.length > TASK_PHOTOS_MAX) {
      throw new InvalidInputError(
        `${field} takes at most ${TASK_PHOTOS_MAX} photos`,
      );
    }
    await Promise.all(
      unique
        .filter((path) => !held.has(path))
        .map((path) => this.claimPhotoPath(chapterId, userId, path, field)),
    );
    return unique;
  }

  /**
   * A short-lived link to one of a task's photos, for whoever may read the
   * task (its assignee, a `tasks:manage` holder, or for a reference photo a
   * member of its following group, #5473; the controller checks).
   */
  async getPhotoDownloadUrl(
    taskId: string,
    chapterId: string,
    photoId: string,
  ): Promise<{ url: string }> {
    const [photo] = (
      await this.taskRepo.findPhotos(chapterId, [taskId])
    ).filter((row) => row.id === photoId);
    // Only paths this API minted and checked are ever stored, but sign
    // nothing outside the chapter's prefix regardless.
    if (!photo || !photo.storage_path.startsWith(taskPhotoPrefix(chapterId))) {
      throw new NotFoundError('This task has no such photo');
    }
    try {
      const url = await this.storageProvider.getSignedDownloadUrl(
        TASKS_BUCKET,
        photo.storage_path,
        TASK_PHOTO_LINK_SECONDS,
      );
      return { url };
    } catch (error) {
      if (/not.?found/i.test(String((error as Error)?.message))) {
        throw new NotFoundError('This photo is no longer available');
      }
      throw error;
    }
  }

  /**
   * The member-facing reads' photos with short-lived links (#4646), signed
   * in one call per read, so a board with many photos loads with no request
   * per photo: each per-photo read counts against the read throttle, and past
   * it the thumbnails drew nothing. Signed like {@link getPhotoDownloadUrl}
   * (inline, {@link TASK_PHOTO_LINK_SECONDS}), and only inside the chapter's
   * prefix. Called by the task list and one-task routes on the views as the
   * reader sees them (`asReadBy`), so a follower's read signs no proof photo;
   * the service's other readers (the calendar feed, Ask) never sign.
   * A failure costs the links, never the read: the client falls back to the
   * per-photo route.
   */
  async withPhotoLinks<T extends TaskView>(
    chapterId: string,
    views: T[],
  ): Promise<T[]> {
    const photos = views.flatMap((view) => view.photos ?? []);
    const links = await this.signPhotos(chapterId, photos);
    return views.map((view) =>
      view.photos
        ? {
            ...view,
            photos: view.photos.map((photo) => {
              const url = links?.urls[photo.storage_path] ?? null;
              return {
                ...photo,
                url,
                url_expires_at: url ? links!.expiresAt : null,
              };
            }),
          }
        : view,
    );
  }

  /** One signing call for these photos' links, or null for none or a failure. */
  private async signPhotos(
    chapterId: string,
    photos: TaskPhoto[],
  ): Promise<{ urls: Record<string, string>; expiresAt: string } | null> {
    const prefix = taskPhotoPrefix(chapterId);
    const paths = [
      ...new Set(
        photos
          .map((photo) => photo.storage_path)
          .filter((path) => path.startsWith(prefix)),
      ),
    ];
    if (paths.length === 0) return null;
    // Stamped before the call, so the stated expiry is never later than the
    // link's own.
    const expiresAt = new Date(
      Date.now() + TASK_PHOTO_LINK_SECONDS * 1000,
    ).toISOString();
    try {
      const urls = await this.storageProvider.getSignedDownloadUrls(
        TASKS_BUCKET,
        paths,
        TASK_PHOTO_LINK_SECONDS,
      );
      return { urls, expiresAt };
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Could not sign task photos for chapter ${chapterId}; reads carry no links`,
        error,
      );
      return null;
    }
  }

  /** Photo rows for new paths of one kind, positioned after `from`. */
  photoRows(
    task: Pick<Task, 'id' | 'chapter_id'>,
    kind: TaskPhotoKind,
    paths: string[],
    createdBy: string,
    from = 0,
  ) {
    return paths.map((storage_path, index) => ({
      task_id: task.id,
      chapter_id: task.chapter_id,
      kind,
      storage_path,
      position: from + index,
      created_by: createdBy,
    }));
  }

  /** The proof photos a completion carries, as read now. */
  async proofPhotosOf(chapterId: string, taskId: string): Promise<TaskPhoto[]> {
    return (await this.taskRepo.findPhotos(chapterId, [taskId])).filter(
      (photo) => photo.kind === 'proof',
    );
  }

  /**
   * Remove photo rows a write let go of, then their stored objects. Best
   * effort once the write stands: a failure is reported, never thrown, and
   * leaves an orphan for the sweep (#2197).
   */
  async dropPhotos(
    chapterId: string,
    taskId: string,
    photos: TaskPhoto[],
  ): Promise<void> {
    if (photos.length === 0) return;
    let removed: TaskPhoto[] = [];
    try {
      removed = await this.taskRepo.deletePhotos(
        chapterId,
        taskId,
        photos.map((photo) => photo.id),
      );
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'task-photo-delete',
        message: `task photo rows delete failed for task ${taskId}`,
        error,
      });
      return;
    }
    await this.releasePhotos(
      chapterId,
      removed.map((photo) => photo.storage_path),
    );
  }

  /**
   * Delete photos a write has just let go of. Best effort: the write already
   * stands, so a failed delete leaves an orphan for the sweep (#2197) and is
   * reported, never thrown. Also after a task given back to Up for grabs is
   * deleted (`OpenTaskService.release`).
   */
  async releasePhotos(
    chapterId: string,
    paths: (string | null | undefined)[],
  ): Promise<void> {
    const prefix = taskPhotoPrefix(chapterId);
    const owned = paths.filter(
      (path): path is string => !!path && path.startsWith(prefix),
    );
    if (owned.length === 0) return;
    try {
      await this.storageProvider.deleteFiles(TASKS_BUCKET, owned);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'task-photo-delete',
        message: `task photo delete failed (${owned.length} object(s))`,
        error,
      });
    }
  }
}
