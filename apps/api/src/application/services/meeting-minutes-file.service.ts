import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import {
  MEETING_MINUTES_FILE_REPOSITORY,
  type IMeetingMinutesFileRepository,
} from '#domain/repositories/meeting-minutes-file.repository.interface';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
} from '#domain/adapters/storage.interface';
import type { MeetingMinutesFile } from '#domain/entities/meeting.entity';
import {
  DOCUMENTS_BUCKET,
  isObjectKeySegment,
  minutesFilePrefix,
  storedFilename,
} from '#domain/constants/storage';
import { MeetingService } from './meeting.service';
import {
  assertUploadRequestAllowed,
  assertUploadedPathUnder,
  mintChapterUpload,
} from './chapter-upload';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';

/** The id `chapterUploadKey` mints: a v4 UUID. */
const UPLOAD_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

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

export interface MinutesFileState {
  file: MinutesFileView | null;
  /** Whether the reader may upload, replace or remove it. */
  can_manage: boolean;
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
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    @Inject(STORAGE_PROVIDER) private readonly storage: IStorageProvider,
  ) {}

  onModuleInit(): void {
    // The row goes with the minutes (cascade); the object goes here.
    this.meetings.onMinutesDeleted(async ({ chapterId, meetingId }) => {
      await this.deleteObjects(chapterId, meetingId, null);
    });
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
      file: row ? await this.view(chapterId, row) : null,
      can_manage: canManage,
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
    const rest = storagePath.startsWith(prefix)
      ? storagePath.slice(prefix.length).split('/')
      : [];
    const [uploadId, segment] = rest;
    if (
      rest.length !== 2 ||
      !UPLOAD_ID.test(uploadId) ||
      !isObjectKeySegment(segment)
    ) {
      throw new BadRequestException('That upload is not for these minutes');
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
    const { saved } = await this.files.replace({
      meeting_id: meetingId,
      chapter_id: chapterId,
      upload_id: uploadId,
      storage_path: storagePath,
      file_name: input.filename.trim().slice(0, 255),
      mime_type: input.content_type,
      size_bytes: input.size_bytes,
      uploaded_by: userId,
    });
    // Everything else under the meeting's folder is the replaced file or an
    // upload that was never finished.
    await this.deleteObjects(chapterId, meetingId, saved.upload_id);
    return { file: await this.view(chapterId, saved), can_manage: true };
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
        throw new ForbiddenException(
          'Only whoever can edit these minutes, or the member who uploaded the file, can remove it.',
        );
      }
    }
    await this.files.remove(chapterId, meetingId);
    await this.deleteObjects(chapterId, meetingId, null);
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private async assertReadable(
    chapterId: string,
    meetingId: string,
    userId: string,
  ): Promise<void> {
    if (!(await this.meetings.canRead(chapterId, meetingId, userId))) {
      throw new NotFoundException('Minutes not found');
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
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException
      ) {
        return false;
      }
      throw error;
    }
  }

  private async view(
    chapterId: string,
    row: MeetingMinutesFile,
  ): Promise<MinutesFileView> {
    const [links, identities] = await Promise.all([
      this.storage.getSignedInlineAndAttachmentUrls(
        DOCUMENTS_BUCKET,
        row.storage_path,
        storedFilename(row.storage_path),
        LINK_SECONDS,
      ),
      row.uploaded_by
        ? this.memberRepo.findChapterMemberIdentities(chapterId)
        : Promise.resolve([]),
    ]);
    const name = row.uploaded_by
      ? identities
          .find((member) => member.user_id === row.uploaded_by)
          ?.display_name?.trim() || 'A member'
      : 'Deleted User';
    return {
      file_name: row.file_name,
      content_type: row.mime_type,
      size_bytes: row.size_bytes,
      uploaded_by: row.uploaded_by,
      uploaded_by_name: name,
      uploaded_at: row.uploaded_at,
      url: links.inline,
      download_url: links.attachment,
    };
  }

  /**
   * Deletes the meeting's stored objects, all but `keepUploadId`'s. Never
   * fails the caller: a leftover object is named by no row, so no reader
   * reaches it, and the next upload or removal tries again.
   */
  private async deleteObjects(
    chapterId: string,
    meetingId: string,
    keepUploadId: string | null,
  ): Promise<void> {
    const prefix = minutesFilePrefix(chapterId, meetingId);
    try {
      const folders = await this.storage.listFolders(DOCUMENTS_BUCKET, prefix);
      const stale = folders.filter((folder) => folder !== keepUploadId);
      const paths = (
        await Promise.all(
          stale.map((folder) =>
            this.storage.listFiles(DOCUMENTS_BUCKET, `${prefix}/${folder}`),
          ),
        )
      ).flat();
      if (paths.length > 0) {
        await this.storage.deleteFiles(DOCUMENTS_BUCKET, paths);
      }
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'meeting-minutes-file-cleanup',
        message: `could not delete uploaded minutes objects for ${meetingId}`,
        error,
      });
    }
  }
}

