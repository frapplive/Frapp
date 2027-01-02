import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  MAX_BACKWORK_UPLOAD_BYTES,
  MAX_BACKWORK_UPLOAD_LABEL,
  MAX_COURSE_NICKNAMES,
  backworkCourseNumber,
  collapseCourseText,
  courseTextTooLong,
  departmentCodeKey,
  isUnredactedStudentCopy,
  normalizeCourseNicknames,
  officeFileType,
} from '@repo/validation';
import {
  BACKWORK_RESOURCE_REPOSITORY,
  BACKWORK_DEPARTMENT_REPOSITORY,
  BACKWORK_PROFESSOR_REPOSITORY,
  BACKWORK_COURSE_REPOSITORY,
  type BackworkAiFill,
  type BackworkCourseWrite,
  type BackworkPublishedColumns,
  type BackworkResourceFilter,
} from '#domain/repositories/backwork.repository.interface';
import type {
  IBackworkResourceRepository,
  IBackworkDepartmentRepository,
  IBackworkProfessorRepository,
  IBackworkCourseRepository,
} from '#domain/repositories/backwork.repository.interface';
import type {
  BackworkDraftFields,
  BackworkResource,
  BackworkDepartment,
  BackworkProfessor,
  BackworkCourse,
  Semester,
  AssignmentType,
  DocumentVariant,
} from '#domain/entities/backwork.entity';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
} from '#domain/adapters/storage.interface';
import { isUniqueViolation } from '#domain/constants/postgres-error-codes';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { documentObjectPaths, storedFilename } from '#domain/constants/storage';
import {
  assertUploadedPathUnder,
  assertUploadRequestAllowed,
  mintChapterUpload,
} from './chapter-upload';
import {
  applyNicknameEdit,
  courseEditRefusal,
} from '#domain/utils/backwork-course-rules';
import { mapWithConcurrency } from '#domain/utils/map-with-concurrency';
import {
  OfficePreviewService,
  type OfficePreview,
} from './office-preview.service';
import { stripUploadedPhotoMetadata } from './uploaded-photo-metadata';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
  ServerError,
  isRefusal,
} from '#domain/errors/domain-error';

const BACKWORK_BUCKET = 'backwork';

/** `chapters/{chapter}/backwork/{upload}/{file}`, and nothing below it. */
const MINTED_BACKWORK_PATH = /^chapters\/[^/]+\/backwork\/[^/]+\/[^/]+$/;

/** Long enough to fetch 50 files one after another on a slow connection. */
const ZIP_LINK_TTL_SECONDS = 15 * 60;

export interface RequestUploadUrlInput {
  chapterId: string;
  filename: string;
  contentType: string;
  sizeBytes?: number;
}

export interface UpsertCourseInput {
  department_id: string;
  course_number: string;
  /** Omitted keeps the stored name; `null` or blank clears it (admin only). */
  name?: string | null;
  /** Nicknames to add; applied in SQL to the row as the write finds it. */
  add_nicknames?: string[];
  /** Nicknames to remove, case-insensitively, before the adds (admin only). */
  remove_nicknames?: string[];
}

/**
 * A document's metadata, as the confirm body and a draft carry it. Every field
 * is optional, so a draft can be saved before any of it is known.
 */
export interface BackworkFieldsInput {
  title?: string | null;
  department_code?: string | null;
  course_number?: string | null;
  /**
   * The course's name, from the upload sheet. Saved only when the course has
   * no name yet: an upload never renames a course.
   */
  course_name?: string | null;
  professor_name?: string | null;
  year?: number | null;
  semester?: string | null;
  assignment_type?: string | null;
  assignment_number?: number | null;
  document_variant?: string | null;
  tags?: string[] | null;
  /** For a draft: the details above that are guesses (`BACKWORK_UNSURE_KEYS`). */
  unsure?: string[] | null;
}

const DRAFT_FIELD_KEYS = [
  'title',
  'department_code',
  'course_number',
  'course_name',
  'professor_name',
  'year',
  'semester',
  'assignment_type',
  'assignment_number',
  'document_variant',
  'tags',
  'unsure',
] as const satisfies ReadonlyArray<keyof BackworkFieldsInput>;

export interface ConfirmUploadInput extends BackworkFieldsInput {
  chapter_id: string;
  uploader_id: string;
  storage_path: string;
  file_hash: string;
  is_redacted?: boolean;
  /**
   * For a draft: false when one of its pages may still show a name, so it
   * waits for the uploader to look (#5252).
   */
  pages_checked?: boolean;
  /**
   * Save as a draft (#5208): the fields are kept as typed, not filed, and the
   * row is visible only to the uploader until it is published.
   */
  draft?: boolean;
}

/** How one file of a batch ended: filed as `resource`, or why it wasn't. */
export interface ConfirmUploadResult {
  storage_path: string;
  resource?: BackworkResource;
  error?: string;
}

/** Files of one batch confirmed side by side: each is a few queries. */
const CONFIRM_CONCURRENCY = 5;

export interface PublishDraftsResult {
  published: BackworkResource[];
  failed: Array<{ id: string; message: string }>;
}

/**
 * Why a document can't be filed as it stands, or null. A Student Copy must
 * have been flattened: its original carries a student's name, and only the
 * browser can redact it (spec § PDF Redaction). The web forms already refuse
 * this; the API holds the line for a draft whose copy type is changed after
 * upload.
 */
function fileRefusal(
  fields: BackworkFieldsInput,
  isRedacted: boolean,
): string | null {
  if (isUnredactedStudentCopy(fields.document_variant, isRedacted)) {
    return 'A Student Copy has to be redacted. This file was uploaded as-is, so pick another copy type or upload it again through bulk upload.';
  }
  return null;
}

/** Department and professor ids already resolved in one publish call. */
type TaxonomyLookups = {
  departments: Map<string, Promise<string | null>>;
  professors: Map<string, Promise<string | null>>;
};

/** `load()` once per key when there is a cache; a failed load isn't kept. */
function memo(
  cache: Map<string, Promise<string | null>> | undefined,
  key: string,
  load: () => Promise<string | null>,
): Promise<string | null> {
  if (!cache) return load();
  const hit = cache.get(key);
  if (hit) return hit;
  const pending = load();
  cache.set(key, pending);
  pending.catch(() => cache.delete(key));
  return pending;
}

/** The keys a caller set, with blanks and undefined dropped. */
function draftFieldsFrom(input: BackworkFieldsInput): BackworkDraftFields {
  const out: Record<string, unknown> = {};
  for (const key of DRAFT_FIELD_KEYS) {
    const value = input[key];
    if (value === undefined || value === null) continue;
    if (typeof value === 'string' && value.trim() === '') continue;
    if (Array.isArray(value) && value.length === 0) continue;
    out[key] = value;
  }
  return out;
}

/** How long the link a draft's pages are read from stays good. */
const DRAFT_FILE_URL_SECONDS = 300;

/**
 * How long an AI fill's claim on a draft holds before another fill may take
 * it over. Well past a real fill (one download of at most 25 MB, a text read
 * and one model call), so it only matters when a fill was cut off by a
 * restart and never released its claim. A fill gives up a minute before it
 * (`AI_FILL_TIME_LIMIT_MS` in `backwork-fill.service.ts`), so a takeover never
 * runs beside a fill that is still going.
 */
export const AI_FILL_CLAIM_STALE_MS = 5 * 60_000;

@Injectable()
export class BackworkService {
  private readonly logger = new Logger(BackworkService.name);

  constructor(
    @Inject(BACKWORK_RESOURCE_REPOSITORY)
    private readonly resourceRepo: IBackworkResourceRepository,
    @Inject(BACKWORK_DEPARTMENT_REPOSITORY)
    private readonly departmentRepo: IBackworkDepartmentRepository,
    @Inject(BACKWORK_PROFESSOR_REPOSITORY)
    private readonly professorRepo: IBackworkProfessorRepository,
    @Inject(BACKWORK_COURSE_REPOSITORY)
    private readonly courseRepo: IBackworkCourseRepository,
    @Inject(STORAGE_PROVIDER)
    private readonly storageProvider: IStorageProvider,
    private readonly previews: OfficePreviewService,
  ) {}

  async requestUploadUrl(input: RequestUploadUrlInput) {
    assertUploadRequestAllowed('backwork', input, {
      limit: {
        bytes: MAX_BACKWORK_UPLOAD_BYTES,
        label: MAX_BACKWORK_UPLOAD_LABEL,
      },
      nameRefusedExtension: true,
    });
    const { signedUrl, storagePath, uploadId } = await mintChapterUpload(
      this.storageProvider,
      BACKWORK_BUCKET,
      `chapters/${input.chapterId}/backwork/`,
      input,
    );
    return { signedUrl, storagePath, resourceId: uploadId };
  }

  /**
   * Upload links for several files at once. One refused file refuses the
   * call, naming which, since the client checked them all first.
   */
  async requestUploadUrls(
    chapterId: string,
    files: Omit<RequestUploadUrlInput, 'chapterId'>[],
  ) {
    return mapWithConcurrency(
      files,
      CONFIRM_CONCURRENCY,
      async (file, index) => {
        try {
          return await this.requestUploadUrl({ chapterId, ...file });
        } catch (error) {
          if (error instanceof InvalidInputError) {
            throw new InvalidInputError(
              `File ${index + 1} (${file.filename}): ${error.message}`,
            );
          }
          throw error;
        }
      },
    );
  }

  /**
   * A path a client names for a new row's file: inside the chapter's folder
   * with no way out of it, naming a file that was actually uploaded, and not
   * already another row's file. Without the last check a member could point
   * a draft at a published resource's object (every path is in the library
   * list) and then delete it by deleting the draft. Without the upload check
   * a row could name a file that never arrived, and every later read of it
   * would fail.
   *
   * Then, once the path is known to be no other row's, a photo's location
   * metadata is removed from the object (#6470).
   */
  private async claimUnusedStoragePath(chapterId: string, storagePath: string) {
    await assertUploadedPathUnder(
      this.storageProvider,
      BACKWORK_BUCKET,
      `chapters/${chapterId}/backwork/`,
      storagePath,
      {
        field: 'storage_path',
        outsidePrefix:
          'storage_path must be within the chapter backwork folder',
        missing:
          "We couldn't find the uploaded file. Upload it again, then save it.",
      },
    );
    // An upload's own file, never the PDF copy kept a folder below one, which
    // goes when that file does.
    if (!MINTED_BACKWORK_PATH.test(storagePath)) {
      throw new InvalidInputError(
        'storage_path must be one an upload URL gave',
      );
    }
    if (
      (await this.resourceRepo.countByStoragePath(chapterId, storagePath)) > 0
    ) {
      throw new ConflictError(
        'storage_path is already in use; request a new upload URL',
      );
    }
    await stripUploadedPhotoMetadata(
      this.storageProvider,
      BACKWORK_BUCKET,
      storagePath,
    );
  }

  /**
   * Deletes a file a row no longer points at, and its PDF copy, unless another row still does
   * or it lies outside this chapter's folder (a row saved before confirm
   * checked the prefix could name another chapter's file, which this
   * chapter's row count can't see), and reports rather than throws when
   * storage refuses: the row change already stands.
   */
  private async deleteFileIfUnused(
    chapterId: string,
    storagePath: string,
    context: string,
  ) {
    if (!storagePath.startsWith(`chapters/${chapterId}/backwork/`)) {
      this.logger.warn(
        `${context}: kept ${storagePath}, it is outside the chapter backwork folder`,
      );
      return;
    }
    try {
      if (
        (await this.resourceRepo.countByStoragePath(chapterId, storagePath)) > 0
      ) {
        this.logger.warn(
          `${context}: kept ${storagePath}, another backwork row still uses it`,
        );
        return;
      }
      await this.storageProvider.deleteFiles(
        BACKWORK_BUCKET,
        documentObjectPaths(storagePath),
      );
    } catch (error) {
      // Reported, not only logged: the row is gone, so nothing in the app
      // can retry, and an admin may have deleted it to take the file down.
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'backwork-file-delete',
        message: `${context}: couldn't delete ${storagePath}`,
        error,
      });
    }
  }

  /**
   * Confirms several uploads, each as {@link confirmUpload} does one. A
   * refusal (the file is already in the library, a bad path) is that file's
   * alone and the rest are still saved, since their bytes are already in
   * storage; any other failure fails the call. Two copies of one file are
   * confirmed one after the other, so the second is told about the first.
   */
  async confirmUploads(
    inputs: ConfirmUploadInput[],
  ): Promise<ConfirmUploadResult[]> {
    const results: ConfirmUploadResult[] = new Array<ConfirmUploadResult>(
      inputs.length,
    );
    const byHash = new Map<string, number[]>();
    inputs.forEach((input, index) => {
      byHash.set(input.file_hash, [
        ...(byHash.get(input.file_hash) ?? []),
        index,
      ]);
    });
    await mapWithConcurrency(
      [...byHash.values()],
      CONFIRM_CONCURRENCY,
      async (indexes) => {
        for (const index of indexes) {
          const input = inputs[index];
          const { storage_path } = input;
          try {
            results[index] = {
              storage_path,
              resource: await this.confirmUpload(input),
            };
          } catch (error) {
            if (!isRefusal(error) || error.getStatus() >= 500) throw error;
            results[index] = { storage_path, error: error.message };
          }
        }
      },
    );
    return results;
  }

  async confirmUpload(input: ConfirmUploadInput): Promise<BackworkResource> {
    await this.claimUnusedStoragePath(input.chapter_id, input.storage_path);

    const existing = await this.resourceRepo.findByFileHash(
      input.chapter_id,
      input.file_hash,
    );
    if (existing) {
      // A draft is invisible to everyone but its uploader, so a 409 for one
      // says so instead of pointing at a library that doesn't show it.
      const message = !existing.draft_fields
        ? 'A file with the same hash already exists in this chapter'
        : existing.uploader_id === input.uploader_id
          ? 'This file is already in your drafts.'
          : 'Someone in your chapter already saved this file as a draft.';
      throw new ConflictError({
        message,
        existingResourceId: existing.id,
      });
    }

    if (input.draft) {
      return this.resourceRepo.create({
        chapter_id: input.chapter_id,
        uploader_id: input.uploader_id,
        storage_path: input.storage_path,
        file_hash: input.file_hash,
        is_redacted: input.is_redacted ?? false,
        draft_fields: {
          ...draftFieldsFrom(input),
          ...(input.pages_checked === false ? { pages_unchecked: true } : {}),
        },
      });
    }

    const isRedacted = input.is_redacted ?? false;
    const refusal = fileRefusal(input, isRedacted);
    if (refusal) throw new InvalidInputError(refusal);

    const columns = await this.resolveColumns(input.chapter_id, input);
    const created = await this.resourceRepo.create({
      chapter_id: input.chapter_id,
      uploader_id: input.uploader_id,
      storage_path: input.storage_path,
      file_hash: input.file_hash,
      ...columns,
      is_redacted: isRedacted,
    });
    await this.nameCourseAfterFiling(input.chapter_id, columns, input, created);
    return created;
  }

  /** The caller's drafts in this chapter, in upload order. */
  async findDrafts(
    chapterId: string,
    uploaderId: string,
  ): Promise<BackworkResource[]> {
    return this.resourceRepo.findDrafts(chapterId, uploaderId);
  }

  /**
   * Sets the given fields on each of the caller's drafts among `ids`, keeping
   * the rest of each draft as it was. A field sent as `null` or blank clears
   * it. Ids that aren't the caller's drafts are left out of the result.
   */
  async updateDrafts(
    chapterId: string,
    uploaderId: string,
    ids: string[],
    fields: BackworkFieldsInput,
    /** False holds them back until somebody looks at their pages. */
    pagesChecked?: false,
  ): Promise<BackworkResource[]> {
    const set = {
      ...draftFieldsFrom(fields),
      ...(pagesChecked === false ? { pages_unchecked: true as const } : {}),
    };
    const cleared = DRAFT_FIELD_KEYS.filter(
      (key) => key in fields && fields[key] !== undefined && !(key in set),
    );
    // Merged in SQL (#5237): an AI fill or another tab's edit that lands
    // while this one runs is kept. A value the uploader set or cleared is
    // theirs now, not the AI's, so it leaves `ai_filled` there too.
    return this.resourceRepo.editDraftFields(ids, chapterId, uploaderId, {
      set,
      clear: cleared,
    });
  }

  /** `updateDrafts` for drafts that each change their own way. */
  async editDrafts(
    chapterId: string,
    uploaderId: string,
    edits: {
      id: string;
      fields: BackworkFieldsInput;
      pages_checked?: false;
    }[],
  ): Promise<BackworkResource[]> {
    const rows = await mapWithConcurrency(
      edits,
      CONFIRM_CONCURRENCY,
      ({ id, fields, pages_checked }) =>
        this.updateDrafts(chapterId, uploaderId, [id], fields, pages_checked),
    );
    return rows.flat();
  }

  /** One of the caller's drafts, or null when it isn't theirs or is gone. */
  async findOwnDraft(
    id: string,
    chapterId: string,
    uploaderId: string,
  ): Promise<BackworkResource | null> {
    const [draft] = await this.resourceRepo.findDraftsByIds(
      [id],
      chapterId,
      uploaderId,
    );
    return draft ?? null;
  }

  /**
   * A redacted draft's stored file, for the AI fill (#5233): the flattened
   * copy, whose text layer holds only the words outside its redaction boxes.
   * Refuses a draft uploaded as-is, whose stored file is the original, so
   * no caller can hand an unredacted file to a model by mistake. Null when
   * the file is gone.
   *
   * The stored size is read first, and a file over `maxBytes` comes back
   * `too_large` without being downloaded: a backwork upload may be up to
   * 100 MB, four times what the text extractor opens, and reading it into
   * memory only to skip it costs the server for nothing.
   */
  async redactedDraftFile(
    draft: BackworkResource,
    maxBytes: number,
  ): Promise<{ bytes: Uint8Array } | 'too_large' | null> {
    if (!draft.is_redacted) {
      throw new ServerError(`Backwork draft ${draft.id} was uploaded as-is`);
    }
    const folder = draft.storage_path.slice(
      0,
      draft.storage_path.lastIndexOf('/'),
    );
    const stored = (
      await this.storageProvider.listObjects(BACKWORK_BUCKET, folder)
    ).find((object) => object.path === draft.storage_path);
    if (!stored) return null;
    if (stored.sizeBytes === undefined) {
      // Storage always reports a size today; if that changes, the fill keeps
      // working and the extractor's own cap still applies after the download.
      this.logger.warn(
        `Backwork draft ${draft.id}: storage reported no size for its file`,
      );
    } else if (stored.sizeBytes > maxBytes) {
      return 'too_large';
    }
    const bytes = await this.storageProvider.downloadFile(
      BACKWORK_BUCKET,
      draft.storage_path,
    );
    return bytes ? { bytes } : null;
  }

  /**
   * Claims one of the caller's drafts for an AI fill, so only one fill reads
   * its file at a time, across every API instance. Returns a release to call
   * when the fill ends, or null when another fill holds the draft. A claim
   * older than `AI_FILL_CLAIM_STALE_MS` is taken over, so a fill cut off by a
   * restart never holds the draft for good.
   */
  async claimAiFill(
    id: string,
    chapterId: string,
    uploaderId: string,
    now: Date = new Date(),
  ): Promise<(() => Promise<void>) | null> {
    const claim = await this.resourceRepo.claimAiFill(
      id,
      chapterId,
      uploaderId,
      now,
      new Date(now.getTime() - AI_FILL_CLAIM_STALE_MS),
    );
    if (!claim) return null;
    return async () => {
      try {
        await this.resourceRepo.releaseAiFill(id, chapterId, claim);
      } catch (error) {
        // The claim goes stale on its own; a failed release only makes the
        // next fill of this draft wait for that.
        this.logger.warn(
          `Backwork draft ${id}: couldn't release its AI fill claim: ${(error as Error)?.message ?? String(error)}`,
        );
      }
    };
  }

  /**
   * Puts an AI fill on one of the caller's drafts. The merge runs in SQL
   * against the draft as it stands at the write (#5237), so a field the
   * uploader set while the model ran is kept: only fields still empty take
   * the fill's value. Null when the draft is gone.
   */
  async applyAiFill(
    id: string,
    chapterId: string,
    uploaderId: string,
    fill: BackworkAiFill,
  ): Promise<BackworkResource | null> {
    return this.resourceRepo.applyAiFill(id, chapterId, uploaderId, fill);
  }

  /**
   * A short-lived link to one of the caller's drafts' stored file, so the
   * uploader's browser can show its pages for checking (#5252). Not a forced
   * download: the page reads it, nobody opens it.
   */
  async draftFileUrl(
    id: string,
    chapterId: string,
    uploaderId: string,
  ): Promise<string> {
    const draft = await this.findOwnDraft(id, chapterId, uploaderId);
    if (!draft) throw new NotFoundError('Draft not found');
    return this.storageProvider.getSignedDownloadUrl(
      BACKWORK_BUCKET,
      draft.storage_path,
      DRAFT_FILE_URL_SECONDS,
    );
  }

  /**
   * One of the caller's drafts as a PDF, when it is a Word, Excel or
   * PowerPoint file, so the upload page can show its pages. A draft filed
   * while it converts keeps its copy, since its file stays at the same path.
   */
  async draftPreview(
    id: string,
    chapterId: string,
    uploaderId: string,
  ): Promise<OfficePreview> {
    const draft = await this.findOwnDraft(id, chapterId, uploaderId);
    if (!draft) throw new NotFoundError('Draft not found');
    const { storage_path: storagePath } = draft;
    return this.previews.open({
      bucket: BACKWORK_BUCKET,
      storagePath,
      type: officeFileType({ storage_path: storagePath }),
      label: `Backwork draft ${id}`,
      stillThere: async () =>
        (await this.resourceRepo.countByStoragePath(chapterId, storagePath)) >
        0,
    });
  }

  /**
   * Records that the uploader has looked at a draft's pages (#5252), so it can
   * be published. When they changed its boxes, their device made the file
   * again from the original and uploaded it to a new path, which replaces the
   * stored file here; the old object is deleted after the row points away from
   * it. Any of their drafts takes a new file: a box drawn over the wrong thing
   * is fixed the same way as a name that was missed.
   */
  async checkDraft(
    id: string,
    chapterId: string,
    uploaderId: string,
    replacement?: {
      storage_path: string;
      file_hash: string;
      /** Covered without the uploader looking: still waits for that. */
      unseen?: boolean;
    },
  ): Promise<BackworkResource> {
    const draft = await this.findOwnDraft(id, chapterId, uploaderId);
    if (!draft) throw new NotFoundError('Draft not found');
    if (!replacement) {
      // Clears the one key in SQL (#5237), so an edit landing meanwhile stays.
      const [row] = await this.resourceRepo.editDraftFields(
        [id],
        chapterId,
        uploaderId,
        { set: {}, clear: ['pages_unchecked'] },
      );
      if (!row) throw new NotFoundError('Draft not found');
      return row;
    }

    // Asked again because the answer was lost: the file is already in place.
    if (
      draft.storage_path === replacement.storage_path &&
      draft.file_hash === replacement.file_hash
    ) {
      return draft;
    }
    await this.claimUnusedStoragePath(chapterId, replacement.storage_path);
    const existing = await this.resourceRepo.findByFileHash(
      chapterId,
      replacement.file_hash,
    );
    if (existing && existing.id !== id) {
      throw new ConflictError({
        message: 'A file with the same hash already exists in this chapter',
        existingResourceId: existing.id,
      });
    }
    // Whatever an earlier fill read is stale: it may read the file again. The
    // swap sets `pages_unchecked`, clears `ai_fill` and keeps every other key
    // as it stands, in one statement: an edit landing meanwhile stays (#5237),
    // and a file nobody has looked at is never publishable in between.
    const row = await this.resourceRepo.replaceDraftFile(
      id,
      chapterId,
      uploaderId,
      {
        storage_path: replacement.storage_path,
        file_hash: replacement.file_hash,
        unseen: replacement.unseen ?? false,
      },
    );
    if (!row) throw new NotFoundError('Draft not found');
    await this.deleteFileIfUnused(
      chapterId,
      draft.storage_path,
      `Replaced backwork draft ${id}'s file`,
    );
    return row;
  }

  /**
   * Files each of the caller's drafts among `ids` the way a confirm would:
   * departments and professors resolved or created, the course named if it
   * had no name. One draft that can't be filed doesn't stop the rest; it is
   * reported in `failed` and stays a draft. An id that isn't the caller's
   * draft (already published, deleted, someone else's) is reported too.
   */
  async publishDrafts(
    chapterId: string,
    uploaderId: string,
    ids: string[],
  ): Promise<PublishDraftsResult> {
    const drafts = await this.resourceRepo.findDraftsByIds(
      ids,
      chapterId,
      uploaderId,
    );
    const byId = new Map(drafts.map((draft) => [draft.id, draft]));
    const result: PublishDraftsResult = { published: [], failed: [] };
    // A batch nearly always shares a department and a professor: look each
    // up once, not once per draft.
    const lookups: TaxonomyLookups = {
      departments: new Map(),
      professors: new Map(),
    };
    for (const id of ids) {
      const draft = byId.get(id);
      if (!draft) {
        result.failed.push({ id, message: 'This draft is no longer here.' });
        continue;
      }
      const fields = (draft.draft_fields ?? {}) as BackworkFieldsInput;
      const refusal = draft.draft_fields?.pages_unchecked
        ? 'Check its pages before you publish it.'
        : fileRefusal(fields, draft.is_redacted);
      if (refusal) {
        result.failed.push({ id, message: refusal });
        continue;
      }
      try {
        const columns = await this.resolveColumns(chapterId, fields, lookups);
        const row = await this.resourceRepo.publishDraft(
          id,
          chapterId,
          uploaderId,
          columns,
        );
        if (!row) {
          result.failed.push({ id, message: 'This draft is no longer here.' });
          continue;
        }
        await this.nameCourseAfterFiling(chapterId, columns, fields, row);
        result.published.push(row);
      } catch (error) {
        this.logger.warn(
          `Couldn't publish backwork draft ${id} for chapter ${chapterId}: ${(error as Error)?.message ?? String(error)}`,
        );
        result.failed.push({
          id,
          message: "Couldn't publish this one. Try again.",
        });
      }
    }
    return result;
  }

  /**
   * Deletes the caller's drafts among `ids` and their files, and answers the
   * ids that went. An id that isn't the caller's draft (already published,
   * deleted, someone else's) is left alone. The rows go first, so a storage
   * failure leaves an unreachable object rather than a row whose file is gone
   * (#3526).
   */
  async deleteDrafts(
    ids: string[],
    chapterId: string,
    uploaderId: string,
  ): Promise<string[]> {
    const deleted = await this.resourceRepo.deleteDrafts(
      ids,
      chapterId,
      uploaderId,
    );
    await mapWithConcurrency(
      deleted,
      CONFIRM_CONCURRENCY,
      ({ id, storage_path }) =>
        this.deleteFileIfUnused(
          chapterId,
          storage_path,
          `Deleted backwork draft ${id}`,
        ),
    );
    return deleted.map(({ id }) => id);
  }

  /** `deleteDrafts` for one, which is not found when it isn't the caller's. */
  async deleteDraft(
    id: string,
    chapterId: string,
    uploaderId: string,
  ): Promise<void> {
    const deleted = await this.deleteDrafts([id], chapterId, uploaderId);
    if (deleted.length === 0) throw new NotFoundError('Draft not found');
  }

  /**
   * The filed columns for a document's fields: department and professor
   * resolved by name, or created. Shared by confirm and publish so both file
   * a document the same way.
   */
  private async resolveColumns(
    chapterId: string,
    fields: BackworkFieldsInput,
    lookups?: TaxonomyLookups,
  ): Promise<BackworkPublishedColumns> {
    let departmentId: string | null = null;
    const departmentCode = fields.department_code;
    if (departmentCode?.trim()) {
      departmentId = await memo(
        lookups?.departments,
        departmentCodeKey(departmentCode),
        () => this.resolveOrCreateDepartment(chapterId, departmentCode),
      );
    }

    let professorId: string | null = null;
    const professorName = fields.professor_name;
    if (professorName?.trim()) {
      professorId = await memo(lookups?.professors, professorName, () =>
        this.resolveOrCreateProfessor(chapterId, professorName),
      );
    }

    return {
      title: fields.title ?? null,
      department_id: departmentId,
      // Trimmed like the course key (`lower(btrim(course_number))`), so the
      // stored number and the course join agree, and without the department
      // code typed in again ("MATH 2010" under MATH is "2010", #5580).
      course_number:
        backworkCourseNumber(departmentCode, fields.course_number ?? '') ||
        null,
      professor_id: professorId,
      year: fields.year ?? null,
      semester: (fields.semester as Semester) ?? null,
      assignment_type: (fields.assignment_type as AssignmentType) ?? null,
      assignment_number: fields.assignment_number ?? null,
      document_variant: (fields.document_variant as DocumentVariant) ?? null,
      tags: fields.tags ?? [],
    };
  }

  /**
   * Names the course from the form's "Course name" if it has none yet. Best
   * effort: the file is filed by now, and a course name that didn't save
   * must not report the upload as failed (the member would retry and hit the
   * duplicate-hash 409). It can be named from the row menu.
   */
  private async nameCourseAfterFiling(
    chapterId: string,
    columns: BackworkPublishedColumns,
    fields: BackworkFieldsInput,
    filed: BackworkResource,
  ): Promise<void> {
    const courseName = fields.course_name
      ? collapseCourseText(fields.course_name)
      : '';
    if (!columns.department_id || !columns.course_number || !courseName) {
      return;
    }
    try {
      await this.nameCourseIfUnnamed(
        chapterId,
        columns.department_id,
        columns.course_number,
        courseName,
      );
    } catch (error) {
      this.logger.warn(
        `Couldn't name course ${columns.course_number} (department ${columns.department_id}) for chapter ${chapterId} after upload ${filed.id}: ${(error as Error)?.message ?? String(error)}`,
      );
    }
  }

  /**
   * The resource with a signed link to its file, good for an hour. The link
   * forces a download saved under the stored filename, like every backwork
   * link the app hands out (#3867): nothing on `/backwork` previews a file,
   * so the app never opens one as a page. That is what the app does, not a
   * boundary: the `download` parameter sits outside the signature, so anyone
   * holding the link can drop it. The gate is the bucket's allowed types.
   */
  async findById(
    id: string,
    chapterId: string,
  ): Promise<BackworkResource & { downloadUrl: string }> {
    const resource = await this.resourceRepo.findById(id, chapterId);
    if (!resource) {
      throw new NotFoundError('Backwork resource not found');
    }

    const downloadUrl = await this.storageProvider.getSignedDownloadUrl(
      BACKWORK_BUCKET,
      resource.storage_path,
      undefined,
      storedFilename(resource.storage_path),
    );

    return { ...resource, downloadUrl };
  }

  /**
   * Signed links for the files a member zips on `/backwork`, in the order
   * asked. An id that isn't in this chapter, or whose object couldn't be
   * signed, is left out rather than failing the batch; the web client says
   * how many it couldn't add. The cap on how many ids one call takes lives
   * on the DTO (`MAX_BACKWORK_ZIP_FILES`).
   *
   * Forced downloads, like every link a member could open directly: the
   * bucket can't pin a content type (`IStorageProvider.getSignedDownloadUrls`).
   */
  async getDownloadUrls(
    ids: string[],
    chapterId: string,
  ): Promise<Array<{ id: string; download_url: string }>> {
    const resources = await this.resourceRepo.findByIds(ids, chapterId);
    if (resources.length === 0) return [];
    const signed = await this.storageProvider.getSignedDownloadUrls(
      BACKWORK_BUCKET,
      resources.map((resource) => resource.storage_path),
      ZIP_LINK_TTL_SECONDS,
      true,
    );
    const byId = new Map(resources.map((resource) => [resource.id, resource]));
    return ids.flatMap((id) => {
      const resource = byId.get(id);
      const url = resource ? signed[resource.storage_path] : undefined;
      return url ? [{ id, download_url: url }] : [];
    });
  }

  async findByChapter(
    chapterId: string,
    filters?: BackworkResourceFilter,
  ): Promise<BackworkResource[]> {
    return this.resourceRepo.findByChapter(chapterId, filters);
  }

  async delete(id: string, chapterId: string): Promise<void> {
    // Admins can delete drafts too: one a member left behind (they left the
    // chapter, or deleted their account) would otherwise hold its file hash
    // forever, since a re-upload of the same file counts as a duplicate.
    const resource = await this.resourceRepo.findById(id, chapterId, {
      includeDrafts: true,
    });
    if (!resource) {
      throw new NotFoundError('Backwork resource not found');
    }

    // The row first, then its file only if no other row still names it
    // (#4550): a row confirmed with another resource's path before confirm
    // refused one in use would otherwise take that resource's file with it
    // when an admin deletes it. Same order and rule as a draft's delete.
    await this.resourceRepo.delete(id, chapterId);
    await this.deleteFileIfUnused(
      chapterId,
      resource.storage_path,
      `Backwork delete ${id}`,
    );
  }

  async getDepartments(chapterId: string): Promise<BackworkDepartment[]> {
    return this.departmentRepo.findByChapter(chapterId);
  }

  async updateDepartment(
    id: string,
    chapterId: string,
    data: { name?: string },
  ): Promise<BackworkDepartment> {
    // The repository scopes the write to the active chapter, so `null` means
    // the department is either gone or owned by another chapter. Both surface
    // as 404 — a `backwork:admin` must not be able to probe for the existence
    // of another chapter's departments by UUID.
    const updated = await this.departmentRepo.update(id, chapterId, data);
    if (!updated) {
      throw new NotFoundError('Department not found');
    }
    return updated;
  }

  async getProfessors(chapterId: string): Promise<BackworkProfessor[]> {
    return this.professorRepo.findByChapter(chapterId);
  }

  async updateProfessor(
    id: string,
    chapterId: string,
    data: { name?: string },
  ): Promise<BackworkProfessor> {
    const updated = await this.professorRepo.update(id, chapterId, data);
    if (!updated) {
      throw new NotFoundError('Professor not found');
    }
    return updated;
  }

  async getCourses(chapterId: string): Promise<BackworkCourse[]> {
    return this.courseRepo.findByChapter(chapterId);
  }

  /**
   * Names a course, or adds to its nicknames, creating its entry on first
   * write. `courseEditRefusal` decides what a non-admin may change; a refused
   * edit is a 403 and writes nothing.
   */
  async upsertCourse(
    chapterId: string,
    input: UpsertCourseInput,
    isAdmin: boolean,
  ): Promise<BackworkCourse> {
    const department = await this.departmentRepo.findById(
      input.department_id,
      chapterId,
    );
    if (!department) {
      throw new NotFoundError('Department not found');
    }
    // Stored as files store it (#5580), so a course named from "MATH 2010"
    // is the course the files under "2010" join.
    const courseNumber = backworkCourseNumber(
      department.code,
      input.course_number,
    );
    if (!courseNumber) {
      throw new InvalidInputError('course_number must not be blank');
    }
    // Read only to answer a refused or impossible edit with a clear 403 or
    // 400; the write itself (`backwork_course_write`) applies the edit to the
    // row as it is when the statement runs, so it never overwrites a change
    // made since this read.
    const stored = await this.courseRepo.findByCourse(
      chapterId,
      department.id,
      courseNumber,
    );
    const setName = input.name !== undefined;
    const name = setName ? collapseCourseText(input.name ?? '') || null : null;
    const remove = (input.remove_nicknames ?? [])
      .map(collapseCourseText)
      .filter(Boolean);
    const add = normalizeCourseNicknames(input.add_nicknames ?? []);
    const refusal = courseEditRefusal(
      stored,
      {
        name: setName ? name : (stored?.name ?? null),
        removeNicknames: remove,
      },
      isAdmin,
    );
    if (refusal) throw new NotAllowedError(refusal);
    const tooLong = courseTextTooLong(name, add);
    if (tooLong) throw new InvalidInputError(tooLong);
    const resultingName = !setName
      ? (stored?.name ?? null)
      : isAdmin
        ? name
        : (stored?.name ?? name);
    const predicted = applyNicknameEdit(
      stored?.nicknames ?? [],
      add,
      remove,
      resultingName,
    );
    if (predicted.length > MAX_COURSE_NICKNAMES) {
      throw new InvalidInputError(
        `A course takes at most ${MAX_COURSE_NICKNAMES} nicknames`,
      );
    }
    if (!stored && !name && add.length === 0) {
      throw new InvalidInputError('Give the course a name or a nickname');
    }
    const written = await this.writeCourse(chapterId, {
      departmentId: department.id,
      courseNumber,
      setName,
      name,
      mayRename: isAdmin,
      add,
      remove,
    });
    if (!written) throw new NotFoundError('Department not found');
    return written;
  }

  /** Deletes a course's name and nicknames (`backwork:admin`). Files keep their course. */
  async deleteCourse(id: string, chapterId: string): Promise<void> {
    const existing = await this.courseRepo.findById(id, chapterId);
    if (!existing) {
      throw new NotFoundError('Course not found');
    }
    await this.courseRepo.delete(id, chapterId);
  }

  /**
   * Deletes a department, or a professor when `entity: 'professor'`. Blocks
   * with a 400 (rather than orphaning the taxonomy on every resource that
   * still references it, which the FK's `on delete set null` would otherwise
   * do silently) while any resource is still tagged with it — `mergeXxx`
   * below is the guided path to clear that first.
   */
  async deleteDepartment(id: string, chapterId: string): Promise<void> {
    const existing = await this.departmentRepo.findById(id, chapterId);
    if (!existing) {
      throw new NotFoundError('Department not found');
    }
    const referenced = await this.resourceRepo.countByDepartment(chapterId, id);
    if (referenced > 0) {
      throw new InvalidInputError(
        `Cannot delete: ${referenced} resource(s) still reference this department. Merge it into another department first.`,
      );
    }
    await this.departmentRepo.delete(id, chapterId);
  }

  async deleteProfessor(id: string, chapterId: string): Promise<void> {
    const existing = await this.professorRepo.findById(id, chapterId);
    if (!existing) {
      throw new NotFoundError('Professor not found');
    }
    const referenced = await this.resourceRepo.countByProfessor(chapterId, id);
    if (referenced > 0) {
      throw new InvalidInputError(
        `Cannot delete: ${referenced} resource(s) still reference this professor. Merge it into another professor first.`,
      );
    }
    await this.professorRepo.delete(id, chapterId);
  }

  /**
   * Merges a duplicate department into another: every resource tagged
   * `sourceId` is reassigned to `targetId`, then `sourceId` is deleted. Not
   * wrapped in a DB transaction — the reassign-then-delete order means the
   * only failure window is a resource created between the two calls, which
   * the FK's `on delete set null` degrades to a blank (not orphaned/broken)
   * department field on that one row, self-healing on the next re-tag. Lower
   * risk than the ledger-touching operations elsewhere in this codebase that
   * do need atomic RPCs.
   */
  async mergeDepartments(
    sourceId: string,
    targetId: string,
    chapterId: string,
  ): Promise<{ reassigned: number }> {
    if (sourceId === targetId) {
      throw new InvalidInputError('Cannot merge a department into itself');
    }
    const [source, target] = await Promise.all([
      this.departmentRepo.findById(sourceId, chapterId),
      this.departmentRepo.findById(targetId, chapterId),
    ]);
    if (!source || !target) {
      throw new NotFoundError('Department not found');
    }
    // Courses first, so the source's names survive the delete below (its FK
    // cascades): each folds into the target's entry for the same course
    // number, created if the target has none.
    await this.foldCourses(chapterId, sourceId, targetId);
    const reassigned = await this.resourceRepo.reassignDepartment(
      chapterId,
      sourceId,
      targetId,
    );
    await this.departmentRepo.delete(sourceId, chapterId);
    return { reassigned };
  }

  async mergeProfessors(
    sourceId: string,
    targetId: string,
    chapterId: string,
  ): Promise<{ reassigned: number }> {
    if (sourceId === targetId) {
      throw new InvalidInputError('Cannot merge a professor into itself');
    }
    const [source, target] = await Promise.all([
      this.professorRepo.findById(sourceId, chapterId),
      this.professorRepo.findById(targetId, chapterId),
    ]);
    if (!source || !target) {
      throw new NotFoundError('Professor not found');
    }
    const reassigned = await this.resourceRepo.reassignProfessor(
      chapterId,
      sourceId,
      targetId,
    );
    await this.professorRepo.delete(sourceId, chapterId);
    return { reassigned };
  }

  /**
   * Folds each of the source department's courses into the target, one
   * `backwork_course_write` per course, then deletes the source course. The
   * write is fill-only (the target keeps its name, or takes the source's when
   * it has none) and adds the source's nicknames and name as nicknames, so
   * what people typed keeps finding the course. Being an upsert, it merges
   * into a twin created a moment ago instead of colliding with it. `clamp`
   * keeps the fold from failing on the table's limits: it drops a nickname
   * over 60 characters (a long losing name) and keeps the first 20, the
   * target's own first.
   */
  private async foldCourses(
    chapterId: string,
    sourceId: string,
    targetId: string,
  ): Promise<void> {
    const sourceCourses = await this.courseRepo.findByDepartment(
      chapterId,
      sourceId,
    );
    for (const course of sourceCourses) {
      const written = await this.courseRepo.write(chapterId, {
        departmentId: targetId,
        courseNumber: course.course_number,
        setName: course.name !== null,
        name: course.name,
        mayRename: false,
        add: [...course.nicknames, ...(course.name ? [course.name] : [])],
        remove: [],
        clamp: true,
      });
      if (!written) throw new NotFoundError('Department not found');
      await this.courseRepo.delete(course.id, chapterId);
    }
  }

  /**
   * The upload sheet's "Course name": fill-only, in one statement, so it
   * never overwrites a name, even one saved a moment ago by someone else.
   */
  private async nameCourseIfUnnamed(
    chapterId: string,
    departmentId: string,
    courseNumber: string,
    name: string,
  ): Promise<void> {
    const tooLong = courseTextTooLong(name, []);
    if (tooLong) throw new InvalidInputError(tooLong);
    await this.writeCourse(chapterId, {
      departmentId,
      courseNumber,
      setName: true,
      name,
      mayRename: false,
      add: [],
      remove: [],
    });
  }

  /**
   * `courseRepo.write`, with the table's check violation (`23514`) answered
   * as a 400: the limits above should catch every case first, and this keeps
   * one they miss from reaching the member as a 500.
   */
  private async writeCourse(
    chapterId: string,
    edit: BackworkCourseWrite,
  ): Promise<BackworkCourse | null> {
    try {
      return await this.courseRepo.write(chapterId, edit);
    } catch (error) {
      if ((error as { code?: string }).code === '23514') {
        throw new InvalidInputError(
          'That name or nickname is too long, or there are too many nicknames',
        );
      }
      throw error;
    }
  }

  private async resolveOrCreateDepartment(
    chapterId: string,
    code: string,
  ): Promise<string> {
    // Matched trimmed and case-insensitively, and a new one stored that way
    // (`departmentCodeKey`, #3918), so "math" files under an existing "MATH"
    // rather than starting a second department.
    const existing = await this.departmentRepo.findByCode(chapterId, code);
    if (existing) return existing.id;

    try {
      const created = await this.departmentRepo.create({
        chapter_id: chapterId,
        code: departmentCodeKey(code),
      });
      return created.id;
    } catch (error) {
      // Another upload created it between the lookup and the insert (bulk
      // upload confirms two files at once, and "math" and "Math" now store
      // the same code): file under that one rather than failing the upload.
      if (!isUniqueViolation(error)) throw error;
      const raced = await this.departmentRepo.findByCode(chapterId, code);
      if (!raced) throw error;
      return raced.id;
    }
  }

  private async resolveOrCreateProfessor(
    chapterId: string,
    name: string,
  ): Promise<string> {
    const existing = await this.professorRepo.findByName(chapterId, name);
    if (existing) return existing.id;

    const created = await this.professorRepo.create({
      chapter_id: chapterId,
      name,
    });
    return created.id;
  }
}
