import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { DOCUMENT_FOLDER_PATH_SEPARATOR } from '@repo/validation';
import {
  GOOGLE_DRIVE_API,
  GoogleDriveApiError,
  type IGoogleDriveApi,
} from '#domain/adapters/google-drive.interface';
import type { ChapterDriveConnection } from '#domain/entities/chapter-drive-connection.entity';
import type {
  ChapterDriveAccess,
  ChapterDriveAccessProblem,
} from '#domain/entities/chapter-drive-access.entity';
import {
  ConflictError,
  NotAllowedError,
  NotFoundError,
  UnavailableError,
} from '#domain/errors/domain-error';
import {
  CHAPTER_DOCUMENT_REPOSITORY,
  type IChapterDocumentRepository,
} from '#domain/repositories/chapter-document.repository.interface';
import {
  CHAPTER_DRIVE_REPOSITORY,
  type IChapterDriveRepository,
} from '#domain/repositories/chapter-drive.repository.interface';
import {
  CHAPTER_DRIVE_ACCESS_REPOSITORY,
  type IChapterDriveAccessRepository,
} from '#domain/repositories/chapter-drive-access.repository.interface';
import { documentListAdmits } from '#domain/utils/document-access';
import {
  driveAccountNames,
  driveRoleOn,
  mailboxOf,
} from '#domain/utils/drive-access';
import {
  reviewDriveAccess,
  withoutGoogleAccount,
  type DriveReview,
  type DriveReviewNoAccount,
} from '#domain/utils/drive-access-review';
import { toReportableError } from '../../../infrastructure/observability/reportable-error';
import { GoogleDriveAccessSweepService } from '../../workers/google-drive-access-sweep.service';
import { ChapterAuditLogService } from '../chapter-audit-log.service';
import {
  GoogleDriveAccessInputsService,
  planFolders,
  type DriveAccessInputs,
} from './google-drive-access-inputs.service';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** A review read this lately is shown again rather than read again. */
const REVIEW_REUSED_MS = 10 * MINUTE_MS;
/** A review older than this is read again before it can be turned on. */
const REVIEW_TRUSTED_MS = 60 * MINUTE_MS;
/** A review nobody answers is dropped after this. */
const REVIEW_KEPT_MS = DAY_MS;
/** How many files with permissions of their own are named. */
const FILES_NAMED = 3;
/** A problem that fixes itself is only worth saying once it lasts. */
const PROBLEM_SAID_AFTER_MS = 10 * MINUTE_MS;

export const DRIVE_ACCESS_STATES = ['off', 'review', 'on'] as const;

/** Where a chapter's Drive access stands, as Settings shows it. */
export interface GoogleDriveAccessStatus {
  state: (typeof DRIVE_ACCESS_STATES)[number];
  /** Frapp is changing who can open folders now. */
  updating: boolean;
  folders_done: number;
  folders_total: number;
  checked_at: string | null;
  problem: ChapterDriveAccessProblem | null;
  /** The folder Google refused, for `folder`, when the viewer sees it. */
  problem_folder: string | null;
  /** Members and roles whose only address Google won't share with. */
  refused: DriveReviewNoAccount[];
}

export interface GoogleDriveAccessReview {
  /** False while the folders are still being read, and the lists are empty. */
  ready: boolean;
  folders_done: number;
  folders_total: number;
  problem: ChapterDriveAccessProblem | null;
  /** Sent back with Turn on, so it does only what is shown here. */
  seen: string | null;
  losing: DriveReview['losing'];
  getting: DriveReview['getting'];
  no_account: DriveReview['no_account'];
}

/**
 * Turning a chapter's Drive access on and off (#6598;
 * `spec/behavior/chapter-docs.md` § Access in Google Drive). The reading and
 * changing is `GoogleDriveAccessRunService`'s, on the worker.
 */
@Injectable()
export class GoogleDriveAccessService {
  constructor(
    @Inject(GOOGLE_DRIVE_API) private readonly drive: IGoogleDriveApi,
    @Inject(CHAPTER_DRIVE_REPOSITORY)
    private readonly connections: IChapterDriveRepository,
    @Inject(CHAPTER_DRIVE_ACCESS_REPOSITORY)
    private readonly access: IChapterDriveAccessRepository,
    @Inject(CHAPTER_DOCUMENT_REPOSITORY)
    private readonly files: IChapterDocumentRepository,
    private readonly inputs: GoogleDriveAccessInputsService,
    private readonly worker: GoogleDriveAccessSweepService,
    private readonly audit: ChapterAuditLogService,
  ) {}

  async status(
    chapterId: string,
    userId: string,
    now = new Date(),
  ): Promise<GoogleDriveAccessStatus> {
    const row = await this.access.find(chapterId);
    const problem = row && problemToSay(row, now);
    const refused = new Set(
      row?.state === 'on'
        ? (await this.access.findAccounts(chapterId))
            .filter((account) => account.refused_at)
            .map((account) => account.email)
        : [],
    );
    const inputs =
      row && (problem === 'folder' || refused.size > 0)
        ? await this.inputs.load(row)
        : null;
    return {
      state: row?.state ?? 'off',
      updating:
        row?.state === 'on' &&
        problem === null &&
        (row.checked_at === null || row.folders_left > 0),
      folders_done: row ? row.folders_total - row.folders_left : 0,
      folders_total: row?.folders_total ?? 0,
      checked_at: row?.state === 'on' ? row.checked_at : null,
      problem,
      problem_folder:
        inputs && problem === 'folder'
          ? folderName(inputs, row?.problem_folder_id, userId)
          : null,
      refused: inputs
        ? withoutGoogleAccount({
            ...inputs,
            nameOf: (email) => (refused.has(mailboxOf(email)) ? null : email),
          }).filter(({ address }) => address !== null)
        : [],
    };
  }

  /**
   * Starts reading who can open each folder in Drive, and changes nothing
   * there. Asking again shows the reading already going, or one just done.
   */
  async startReview(
    chapterId: string,
    userId: string,
    now = new Date(),
  ): Promise<GoogleDriveAccessReview> {
    const connection = await this.copiedFolder(chapterId);
    const row = await this.access.find(chapterId);
    if (row?.state === 'on') throw new ConflictError(ALREADY_ON);
    if (row && reviewStands(row, connection, now)) {
      if (row.checked_at === null) return notReady(row, now);
      const ready = await this.readyReview(row, connection, userId, now);
      if (ready) return ready;
    }
    const inputs = await this.inputs.load(connection);
    await this.assertMayDecide(chapterId, inputs, userId);
    await this.assertMayShare(connection);
    const started = await this.access.startReview({
      chapter_id: chapterId,
      folder_id: connection.folder_id,
      requested_by: userId,
      now,
      drop_at: new Date(now.getTime() + REVIEW_KEPT_MS),
    });
    if (!started) throw new ConflictError(ALREADY_ON);
    this.worker.wake();
    return notReady(started, now);
  }

  /** Who would lose and get access, once every folder has been read. */
  async review(
    chapterId: string,
    userId: string,
    now = new Date(),
  ): Promise<GoogleDriveAccessReview> {
    const row = await this.access.find(chapterId);
    if (row?.state !== 'review') {
      throw new NotFoundError('There’s nothing to review.');
    }
    if (row.checked_at === null) return notReady(row, now);
    const connection = await this.copiedFolder(chapterId);
    const ready = await this.readyReview(row, connection, userId, now);
    if (!ready) throw changed();
    return ready;
  }

  /**
   * Makes Drive follow Frapp from now on. `seen` is what the officer was shown:
   * when something else would happen by now, they are shown that first.
   */
  async turnOn(
    chapterId: string,
    userId: string,
    seen: string,
    now = new Date(),
  ): Promise<GoogleDriveAccessStatus> {
    const connection = await this.copiedFolder(chapterId);
    const row = await this.access.find(chapterId);
    if (row?.state === 'on') return this.status(chapterId, userId, now);
    const readAt = row?.checked_at ? Date.parse(row.checked_at) : null;
    if (
      !row ||
      readAt === null ||
      row.folder_id !== connection.folder_id ||
      now.getTime() - readAt > REVIEW_TRUSTED_MS
    ) {
      throw changed();
    }
    const review = await this.readyReview(row, connection, userId, now);
    if (review?.seen !== seen) throw changed();
    // The first daily check, at a time of the chapter's own.
    const nextCheck = new Date(
      now.getTime() + (0.75 + Math.random() / 2) * DAY_MS,
    );
    if (!(await this.access.turnOn(row, userId, now, nextCheck))) {
      throw changed();
    }
    this.worker.wake();
    await this.audit.record({
      chapterId,
      actorUserId: userId,
      action: 'drive_access_on',
      targetType: 'chapter',
    });
    return this.status(chapterId, userId, now);
  }

  /** Stops following. Everyone keeps the access they have in Drive. */
  async turnOff(chapterId: string, userId: string): Promise<void> {
    const row = await this.access.find(chapterId);
    if (!(await this.access.turnOff(chapterId)) || row?.state !== 'on') return;
    await this.audit.record({
      chapterId,
      actorUserId: userId,
      action: 'drive_access_off',
      targetType: 'chapter',
    });
  }

  /** The review of folders already read; null when one came since. */
  private async readyReview(
    row: ChapterDriveAccess,
    connection: ChapterDriveConnection,
    userId: string,
    now: Date,
  ): Promise<GoogleDriveAccessReview | null> {
    const [inputs, read, accounts] = await Promise.all([
      this.inputs.load(connection),
      this.access.findFolders(row.chapter_id),
      this.access.findAccounts(row.chapter_id),
    ]);
    await this.assertMayDecide(row.chapter_id, inputs, userId);
    const known = new Map(read.map((each) => [each.drive_folder_id, each]));
    const unread = inputs.documents.some(
      (each) => !known.has(each.drive_folder_id),
    );
    if (inputs.unplaced > 0 || unread) return null;
    const nameOf = driveAccountNames(
      accounts,
      read.flatMap((each) => each.entries),
      now,
    );
    const review = reviewDriveAccess({
      folders: planFolders(inputs, nameOf),
      now: known,
      frappEmail: this.drive.serviceAccountEmail() ?? '',
      documents: inputs.documents,
      seers: inputs.seers,
      parts: inputs.parts,
      nameOf,
    });
    return {
      ready: true,
      folders_done: row.folders_total,
      folders_total: row.folders_total,
      problem: null,
      seen: createHash('sha256')
        .update(JSON.stringify(review))
        .digest('hex')
        .slice(0, 32),
      ...review,
    };
  }

  /** The connected folder, once every folder in it has been read. */
  private async copiedFolder(
    chapterId: string,
  ): Promise<ChapterDriveConnection> {
    if (!this.drive.isConfigured()) {
      throw new UnavailableError(
        'Google Drive isn’t available on this server yet.',
      );
    }
    const connection = await this.connections.findLive(chapterId);
    if (!connection) throw new NotFoundError('No Drive folder is connected.');
    if (connection.status === 'no_access') {
      throw new ConflictError(
        'Frapp can’t see the folder in Google Drive any more. Share it with Frapp again first.',
      );
    }
    if (connection.last_synced_at === null) {
      throw new ConflictError(
        'Frapp is still copying the folder. Try again when it’s done.',
      );
    }
    // Whoever opens a folder in Drive opens the ones in it, whosever they are.
    if (connection.folders_elsewhere > 0) {
      throw new ConflictError(
        'Another chapter’s folder is inside this one. Move it out in Google Drive first.',
      );
    }
    const closed = connection.folders_left_out;
    if (closed > 0) {
      throw new ConflictError(
        closed === 1
          ? 'Frapp can’t open 1 folder in it. Share it with Frapp in Google Drive first.'
          : `Frapp can’t open ${closed} folders in it. Share them with Frapp in Google Drive first.`,
      );
    }
    return connection;
  }

  /**
   * Whoever turns this on decides for every folder, and the review names them
   * all, so they have to see them all. A file kept from some of the people who
   * see its folder can't be kept from them in Drive, so it has to go first.
   */
  private async assertMayDecide(
    chapterId: string,
    { documents, seers }: Pick<DriveAccessInputs, 'documents' | 'seers'>,
    userId: string,
  ): Promise<void> {
    const holder = seers.find((seer) => seer.userId === userId)?.holder;
    const seesAll =
      holder !== undefined &&
      documents.every((folder) =>
        documentListAdmits(folder.who_can_see, holder),
      );
    if (!seesAll) {
      throw new NotAllowedError(
        'Only someone who can see every folder can change who opens them in Drive.',
      );
    }
    const kept = await this.files.findDriveCopiesWithList(chapterId);
    if (kept.length === 0) return;
    const names = kept
      .filter((file) => documentListAdmits(file.who_can_see, holder))
      .slice(0, FILES_NAMED)
      .map((file) => file.title);
    throw new ConflictError(
      [
        kept.length === 1
          ? '1 file has permissions of its own'
          : `${kept.length} files have permissions of their own`,
        ', which Google Drive can’t follow',
        names.length > 0 ? `: ${names.join(', ')}` : '',
        '. Set each to “Same as its folder” first.',
      ].join(''),
    );
  }

  /** Whether Google lets Frapp change who can open the folder. */
  private async assertMayShare(
    connection: ChapterDriveConnection,
  ): Promise<void> {
    let found: Awaited<ReturnType<IGoogleDriveApi['readAccess']>>;
    try {
      found = await this.drive.readAccess(connection.folder_id);
    } catch (error) {
      if (error instanceof GoogleDriveApiError && error.kind === 'not_found') {
        throw new ConflictError(
          'Frapp can’t see the folder in Google Drive any more. Share it with Frapp again first.',
        );
      }
      throw new UnavailableError(
        'Couldn’t reach Google Drive. Try again in a moment.',
        { cause: toReportableError(error) },
      );
    }
    if (found.inSharedDrive) {
      throw new ConflictError({
        code: 'google_drive.shared_drive',
        message:
          'This folder is in a shared drive. Connect one in the chapter’s own Google Drive.',
      });
    }
    if (!found.canShare) {
      throw new ConflictError({
        code: 'google_drive.make_editor',
        message: `In Google Drive, change ${this.drive.serviceAccountEmail()} from Viewer to Editor.`,
      });
    }
  }
}

/**
 * A folder's name as Documents shows it, without the connected one's. Null for
 * someone Frapp doesn't show it to.
 */
function folderName(
  { documents, seers }: Pick<DriveAccessInputs, 'documents' | 'seers'>,
  driveFolderId: string | null | undefined,
  userId: string,
): string | null {
  const folder = documents.find((it) => it.drive_folder_id === driveFolderId);
  const viewer = seers.find((seer) => seer.userId === userId);
  if (!folder || !viewer || driveRoleOn(folder, viewer) === null) return null;
  const top = `${documents[0].name}${DOCUMENT_FOLDER_PATH_SEPARATOR}`;
  const { name } = folder;
  return name.startsWith(top) ? name.slice(top.length) : name;
}

const ALREADY_ON = 'Access in Drive already follows Frapp.';

/** What the officer was shown isn't what turning on would do any more. */
const changed = () =>
  new ConflictError({
    code: 'google_drive.access_changed',
    message: 'Who can open the folders has changed. Look at the list again.',
  });

/** Whether a review is still being read, or was read just now. */
function reviewStands(
  row: ChapterDriveAccess,
  connection: ChapterDriveConnection,
  now: Date,
): boolean {
  if (row.folder_id !== connection.folder_id) return false;
  if (row.checked_at === null) return row.problem === null;
  return now.getTime() - Date.parse(row.checked_at) < REVIEW_REUSED_MS;
}

function notReady(row: ChapterDriveAccess, now: Date): GoogleDriveAccessReview {
  return {
    ready: false,
    folders_done: row.folders_total - row.folders_left,
    folders_total: row.folders_total,
    problem: problemToSay(row, now),
    seen: null,
    losing: [],
    getting: [],
    no_account: [],
  };
}

/**
 * The problem an officer should hear about. Google refusing for a minute, or a
 * folder the copy hasn't got to, puts itself right.
 */
function problemToSay(
  row: ChapterDriveAccess,
  now: Date,
): ChapterDriveAccessProblem | null {
  const passes = row.problem === 'google' || row.problem === 'waiting';
  const since = row.problem_since ? Date.parse(row.problem_since) : 0;
  return passes && now.getTime() - since < PROBLEM_SAID_AFTER_MS
    ? null
    : row.problem;
}
