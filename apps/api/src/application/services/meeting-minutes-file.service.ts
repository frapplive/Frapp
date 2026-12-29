import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import {
  MEETING_MINUTES_FILE_REPOSITORY,
  type IMeetingMinutesFileRepository,
} from '#domain/repositories/meeting-minutes-file.repository.interface';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
} from '#domain/adapters/storage.interface';
import type { MeetingMinutesFile } from '#domain/entities/meeting.entity';
import {
  DOCUMENTS_BUCKET,
  minutesFilePrefix,
  storedFilename,
} from '#domain/constants/storage';
import { MeetingService } from './meeting.service';
import {
  assertUploadRequestAllowed,
  assertUploadedPathUnder,
  mintChapterUpload,
  mintedUploadId,
} from './chapter-upload';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { stripUploadedPhotoMetadata } from './uploaded-photo-metadata';
import {
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

/**
 * How old an upload nobody confirmed must be before a later upload or
 * removal clears it. Long past any upload in progress, so another editor's
 * file on its way up is never taken.
 */
export const ABANDONED_MINUTES_UPLOAD_MS = 6 * 60 * 60 * 1000;

/** How long a link to the file works. */
const LINK_SECONDS = 60 * 60;

/** What the uploader's device said about the file. */
export interface MinutesFileInput {
  filename: string;
  content_type: string;
  size_bytes: number;
}

/** The meeting's uploaded minutes as a reader gets them. */
export interface MinutesFileView {
  file_name: string;
  content_type: string;
  size_bytes: number;
  uploaded_by: string | null;
  uploaded_by_name: string;
  uploaded_at: string;
  /** Serves the file as stored, for a viewer that draws it. */
  url: string;
  /** The same file saved under its name. */
  download_url: string;
}

/** Which of a meeting's stored uploads a clean-up takes. */
interface StoredUploads {
  skip: readonly (string | null | undefined)[];
  minAgeMs: number;
}

export interface MinutesFileState {
  file: MinutesFileView | null;
  /** Whether the reader may upload or replace it: whoever may edit the minutes. */
  can_manage: boolean;
  /** Whether the reader may remove it: an editor, or the file's uploader. */
  can_remove: boolean;
}

/**
 * A meeting's uploaded minutes (#6313, asked by Shawn: "the recording
 * secretary will also take minutes"; `spec/behavior/meetings.md` § Uploaded
 * minutes): the chapter's own minutes file, kept beside Frapp's.
 *
 * Who reads it is the minutes' own rule, asked of `MeetingService` on every
 * read, so the file is readable exactly when the minutes are: a member the
 * event leaves out, or anyone but the author while the minutes are a draft,
 * gets the 404 a missing id does. Who uploads, replaces and removes it is
 * whoever may edit the minutes (`MeetingService.editableBy`); its uploader
 * may also remove it while they can still read the minutes.
 *
 * The file is not a Documents row and Frapp AI never reads it: either would
 * be read by a rule other than the meeting's.
 */
@Injectable()
export class MeetingMinutesFileService implements OnModuleInit {
  private readonly logger = new Logger(MeetingMinutesFileService.name);

  constructor(
    private readonly meetings: MeetingService,
    @Inject(MEETING_MINUTES_FILE_REPOSITORY)
    private readonly files: IMeetingMinutesFileRepository,
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    @Inject(STORAGE_PROVIDER) private readonly storage: IStorageProvider,
  ) {}

  onModuleInit(): void {
    // Undo has passed and the row went with the minutes, so everything under
    // their folder is now named by nothing: it all goes. A failure is thrown,
    // so the sweep that asked comes back to them.
    this.meetings.onMinutesDeleted(({ chapterId, meetingId }) =>
      this.deleteStored(chapterId, meetingId, { skip: [], minAgeMs: 0 }),
    );
  }

  async state(
    chapterId: string,
    meetingId: string,
    userId: string,
  ): Promise<MinutesFileState> {
    await this.assertReadable(chapterId, meetingId, userId);
    const [row, canManage] = await Promise.all([
      this.files.find(chapterId, meetingId),
      this.canEdit(chapterId, meetingId, userId),
    ]);
    return {
      file: row ? await this.view(row) : null,
      can_manage: canManage,
      can_remove: canManage || (!!row && row.uploaded_by === userId),
    };
  }

  /** Signs an upload for a new file. Nothing is stored until `uploaded`. */
  async requestUpload(
    chapterId: string,
    meetingId: string,
    userId: string,
    input: MinutesFileInput,
  ): Promise<{ upload_url: string; storage_path: string }> {
    await this.meetings.editableBy(chapterId, meetingId, userId);
    assertUploadRequestAllowed('document', {
      filename: input.filename,
      contentType: input.content_type,
      sizeBytes: input.size_bytes,
    });
    const { signedUrl, storagePath } = await mintChapterUpload(
      this.storage,
      DOCUMENTS_BUCKET,
      `${minutesFilePrefix(chapterId, meetingId)}/`,
      { filename: input.filename, contentType: input.content_type },
    );
    return { upload_url: signedUrl, storage_path: storagePath };
  }

  /**
   * The upload is in storage: make it the meeting's file, replacing an
   * earlier one, whose object is then deleted. The path must be exactly one
   * the mint builds for this meeting (`{prefix}/{upload id}/{file}`), so no
   * other object, a Documents file included, can be claimed.
   */
  async uploaded(
    chapterId: string,
    meetingId: string,
    userId: string,
    storagePath: string,
    input: MinutesFileInput,
  ): Promise<MinutesFileState> {
    await this.meetings.editableBy(chapterId, meetingId, userId);
    assertUploadRequestAllowed('document', {
      filename: input.filename,
      contentType: input.content_type,
      sizeBytes: input.size_bytes,
    });
    const prefix = `${minutesFilePrefix(chapterId, meetingId)}/`;
    const uploadId = mintedUploadId(prefix, storagePath);
    if (uploadId === null) {
      throw new InvalidInputError('That upload is not for these minutes');
    }
    await assertUploadedPathUnder(
      this.storage,
      DOCUMENTS_BUCKET,
      prefix,
      storagePath,
      {
        outsidePrefix: 'That upload is not for these minutes',
        missing: 'The file has not finished uploading',
        field: 'storage_path',
      },
    );
    // A photographed page of minutes is saved without the place it was
    // taken (#6470). Only an editor of these minutes reaches here.
    await stripUploadedPhotoMetadata(
      this.storage,
      DOCUMENTS_BUCKET,
      storagePath,
    );
    const { saved, replaced } = await this.files.replace({
      meeting_id: meetingId,
      chapter_id: chapterId,
      upload_id: uploadId,
      storage_path: storagePath,
      file_name: input.filename.trim().slice(0, 255),
      mime_type: input.content_type,
      size_bytes: input.size_bytes,
      uploaded_by: userId,
    });
    // Only what this confirm replaced goes now. Another editor's upload may
    // be on its way up, or may have just been saved over this one, so the
    // rest of the folder is cleared only once it is long abandoned.
    if (replaced) await this.deleteObject(replaced);
    await this.clearFolder(chapterId, meetingId, {
      skip: [saved.upload_id, replaced?.upload_id],
      minAgeMs: ABANDONED_MINUTES_UPLOAD_MS,
    });
    return {
      file: await this.view(saved),
      can_manage: true,
      can_remove: true,
    };
  }

  async remove(
    chapterId: string,
    meetingId: string,
    userId: string,
  ): Promise<void> {
    await this.assertReadable(chapterId, meetingId, userId);
    if (!(await this.canEdit(chapterId, meetingId, userId))) {
      const row = await this.files.find(chapterId, meetingId);
      if (!row || row.uploaded_by !== userId) {
        throw new NotAllowedError(
          'Only whoever can edit these minutes, or the member who uploaded the file, can remove it.',
        );
      }
    }
    const removed = await this.files.remove(chapterId, meetingId);
    // The removed row's file only: an upload confirmed a moment later is the
    // minutes' new file, not this one.
    if (removed) await this.deleteObject(removed);
    await this.clearFolder(chapterId, meetingId, {
      skip: [removed?.upload_id],
      minAgeMs: ABANDONED_MINUTES_UPLOAD_MS,
    });
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private async assertReadable(
    chapterId: string,
    meetingId: string,
    userId: string,
  ): Promise<void> {
    if (!(await this.meetings.canRead(chapterId, meetingId, userId))) {
      throw new NotFoundError('Minutes not found');
    }
  }

  private async canEdit(
    chapterId: string,
    meetingId: string,
    userId: string,
  ): Promise<boolean> {
    try {
      await this.meetings.editableBy(chapterId, meetingId, userId);
      return true;
    } catch (error) {
      if (error instanceof NotAllowedError || error instanceof NotFoundError) {
        return false;
      }
      throw error;
    }
  }

  private async view(row: MeetingMinutesFile): Promise<MinutesFileView> {
    // The uploader by their own row, which account deletion keeps as a
    // "Deleted User" tombstone; a member who left keeps their name.
    const [links, [uploader]] = await Promise.all([
      this.storage.getSignedInlineAndAttachmentUrls(
        DOCUMENTS_BUCKET,
        row.storage_path,
        storedFilename(row.storage_path),
        LINK_SECONDS,
      ),
      row.uploaded_by
        ? this.userRepo.findDisplayIdentitiesByIds([row.uploaded_by])
        : Promise.resolve([]),
    ]);
    return {
      file_name: row.file_name,
      content_type: row.mime_type,
      size_bytes: row.size_bytes,
      uploaded_by: row.uploaded_by,
      uploaded_by_name: uploader?.display_name?.trim() || 'A member',
      uploaded_at: row.uploaded_at,
      url: links.inline,
      download_url: links.attachment,
    };
  }

  /** Deletes one row's object. Never fails the caller (`clearFolder`). */
  private async deleteObject(row: MeetingMinutesFile): Promise<void> {
    try {
      await this.storage.deleteFile(DOCUMENTS_BUCKET, row.storage_path);
    } catch (error) {
      this.reportCleanup(row.meeting_id, error);
    }
  }

  /**
   * `deleteStored` for an upload or a removal, which it never fails: a
   * leftover object is named by no row, so no reader reaches it, and the next
   * one tries again.
   */
  private async clearFolder(
    chapterId: string,
    meetingId: string,
    which: StoredUploads,
  ): Promise<void> {
    try {
      await this.deleteStored(chapterId, meetingId, which);
    } catch (error) {
      this.reportCleanup(meetingId, error);
    }
  }

  /**
   * Deletes what is stored under the meeting's folder: every upload but the
   * one the row names now and those in `skip` (already dealt with), and only
   * those at least `minAgeMs` old.
   */
  private async deleteStored(
    chapterId: string,
    meetingId: string,
    { skip, minAgeMs }: StoredUploads,
  ): Promise<void> {
    const prefix = minutesFilePrefix(chapterId, meetingId);
    const current =
      minAgeMs > 0 ? await this.files.find(chapterId, meetingId) : null;
    const kept = new Set([...skip, current?.upload_id].filter(Boolean));
    const folders = (
      await this.storage.listFolders(DOCUMENTS_BUCKET, prefix)
    ).filter((folder) => !kept.has(folder));
    const cutoff = Date.now() - minAgeMs;
    const paths = (
      await Promise.all(
        folders.map((folder) =>
          this.storage.listObjects(DOCUMENTS_BUCKET, `${prefix}/${folder}`),
        ),
      )
    )
      .flat()
      // An object with no stored-at time is never taken for old.
      .filter(
        (object) =>
          minAgeMs === 0 ||
          (object.createdAt !== null && object.createdAt.getTime() <= cutoff),
      )
      .map((object) => object.path);
    if (paths.length > 0) {
      await this.storage.deleteFiles(DOCUMENTS_BUCKET, paths);
    }
  }

  private reportCleanup(meetingId: string, error: unknown): void {
    reportCaughtFailure(this.logger, {
      level: 'warning',
      site: 'meeting-minutes-file-cleanup',
      message: `could not delete uploaded minutes objects for ${meetingId}`,
      error,
    });
  }
}
