import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
} from '@nestjs/common';
import {
  DOCUMENT_FOLDER_NAME_MAX,
  DOCUMENT_FOLDER_PATH_ELLIPSIS,
  DOCUMENT_FOLDER_PATH_SEPARATOR,
  MAX_UPLOAD_BYTES,
} from '@repo/validation';
import {
  GOOGLE_DRIVE_API,
  GOOGLE_DRIVE_FOLDER_MIME,
  GoogleDriveApiError,
  type IGoogleDriveApi,
} from '#domain/adapters/google-drive.interface';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
} from '#domain/adapters/storage.interface';
import {
  CHAPTER_DOCUMENT_REPOSITORY,
  type IChapterDocumentRepository,
} from '#domain/repositories/chapter-document.repository.interface';
import {
  CHAPTER_DOCUMENT_FOLDER_REPOSITORY,
  type IChapterDocumentFolderRepository,
} from '#domain/repositories/chapter-document-folder.repository.interface';
import {
  CHAPTER_DRIVE_REPOSITORY,
  type IChapterDriveRepository,
} from '#domain/repositories/chapter-drive.repository.interface';
import type {
  ChapterDocument,
  ChapterDocumentFolder,
} from '#domain/entities/chapter-document.entity';
import type { ChapterDriveConnection } from '#domain/entities/chapter-drive-connection.entity';
import { isUniqueViolation } from '#domain/constants/postgres-error-codes';
import { listNoWiderThan } from '#domain/utils/document-access';
import { keepLease } from '#domain/utils/keep-lease';
import {
  DOCUMENTS_BUCKET,
  documentObjectPaths,
} from '#domain/constants/storage';
import { chapterUploadKey } from '../chapter-upload';
import { reportCaughtFailure } from '../../../infrastructure/observability/report-caught-failure';
import { toReportableError } from '../../../infrastructure/observability/reportable-error';
import { noteOnRow } from '../../../infrastructure/observability/request-trips';
import { record } from '../../../infrastructure/observability/rows';
import { withoutPhotoMetadata } from '#domain/utils/image-metadata';
import {
  readDriveTree,
  type DriveTree,
  type PlannedFile,
} from './google-drive-tree';

/**
 * How long a claimed folder is this server's before another may take it.
 * Renewed every `DRIVE_BEAT_MS` while a pass runs, however long that is.
 */
export const DRIVE_LEASE_MS = 5 * 60 * 1000;
const DRIVE_BEAT_MS = 60 * 1000;
/**
 * How long a pass copies before it starts no more and is due again at once,
 * so what is already in shows in Documents with its count, and another
 * chapter's turn comes. Counted from the first copy: however long the folders
 * took to read, every pass brings files in.
 */
export const DRIVE_COPY_TIME_MS = 25 * 60 * 1000;
/**
 * Files Google won't hand over, or fails on, that a pass tries; the rest wait
 * for the next.
 */
export const DRIVE_REFUSALS_MAX = 300;
/**
 * Files in a row Google fails on before each is tried only once, until one
 * comes through: it may be Google, and a wait for each would be hours.
 */
const DRIVE_FAILURES_IN_A_ROW = 3;
/** Documents removed at a time. */
const REMOVE_BATCH = 100;
/** How soon a pass that broke is tried again. */
const TRY_AGAIN_MS = 5 * 60 * 1000;
/**
 * The waits before one Drive call is tried again, once it was told to slow
 * down or got no answer. A tree of thousands of calls would otherwise start
 * over for one.
 */
const RETRY_WAITS_MS = [1_000, 2_000, 4_000, 8_000, 16_000];
/** A Frapp folder name's longest. */
const FOLDER_NAME_MAX = DOCUMENT_FOLDER_NAME_MAX;
/** A shortened path's longest, leaving room for `freeName`'s " (2)". */
const SHORTENED_MAX = FOLDER_NAME_MAX - 5;
/** Stands for the middle of a synced folder's path too long to name whole. */
const ELLIPSIS = DOCUMENT_FOLDER_PATH_ELLIPSIS;

export type DriveSyncOutcome =
  | 'synced'
  | 'more'
  | 'no_access'
  | 'rate_limited'
  | 'disconnected'
  /** Given back or lost before it finished; another pass takes it from there. */
  | 'stopped';

/**
 * Copies a chapter's connected Google Drive folder into Documents and keeps
 * the copies matching it (#5157; `spec/behavior/chapter-docs.md` § Google
 * Drive folder). The worker hands it one claimed connection at a time.
 *
 * A pass reads the whole folder tree, files new and changed files (for
 * `DRIVE_COPY_TIME_MS`, the rest next pass, which is then due at once),
 * renames and refiles copies whose name or folder changed without
 * re-downloading them, and removes copies of files that left the folder.
 * Drive's modified time says whether a file changed.
 *
 * A pass holds the connection by a short lease it keeps renewing. When this
 * server stops, every pass gives its connection back, so the next server goes
 * on with it at once; what was copied stays and isn't copied again.
 *
 * Who can see a copy (#5220): each Drive folder has one Frapp folder, found
 * by its Drive id, so a rename in Drive renames it and its list stays. The
 * connected folder's starts with the connection's list, and a new subfolder
 * with its parent's. Sync never writes a list after that, and never moves a
 * copy into a folder more people may see: it leaves the copy where it was,
 * marked, until someone who manages documents opens it up.
 */
@Injectable()
export class GoogleDriveSyncService implements OnModuleDestroy {
  private readonly logger = new Logger(GoogleDriveSyncService.name);
  /** Gives back the connection of each pass under way. */
  private readonly giveBacks = new Set<() => Promise<void>>();
  /** Set once this server starts shutting down. */
  private stopping = false;

  constructor(
    @Inject(GOOGLE_DRIVE_API) private readonly drive: IGoogleDriveApi,
    @Inject(CHAPTER_DRIVE_REPOSITORY)
    private readonly connections: IChapterDriveRepository,
    @Inject(CHAPTER_DOCUMENT_REPOSITORY)
    private readonly documents: IChapterDocumentRepository,
    @Inject(CHAPTER_DOCUMENT_FOLDER_REPOSITORY)
    private readonly folders: IChapterDocumentFolderRepository,
    @Inject(STORAGE_PROVIDER) private readonly storage: IStorageProvider,
  ) {}

  /** Milliseconds now, and a wait; fields so specs can move time. */
  protected clock: () => number = () => Date.now();
  protected wait: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms).unref());

  isAvailable(): boolean {
    return this.drive.isConfigured();
  }

  /** A deploy stops this server: each pass stops where it is. */
  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    await Promise.all([...this.giveBacks].map((giveBack) => giveBack()));
  }

  async process(
    connection: ChapterDriveConnection,
    now: Date,
  ): Promise<DriveSyncOutcome> {
    // The claim always sets one; a row without isn't this worker's.
    const token = connection.sync_lease_token;
    if (!token) return 'stopped';
    const cleaningUp = connection.status === 'disconnecting';
    const pass: Pass = { token, filed: null };
    const stop = new AbortController();
    const letGo = keepLease({
      heldUntil: this.clock() + DRIVE_LEASE_MS,
      leaseMs: DRIVE_LEASE_MS,
      beatMs: DRIVE_BEAT_MS,
      now: () => new Date(this.clock()),
      renew: (at) =>
        this.connections.renewLease(
          connection.id,
          token,
          new Date(at.getTime() + DRIVE_LEASE_MS),
          // An officer who disconnects ends a pass that copies.
          cleaningUp ? null : soFar(pass),
        ),
      onRenewalFailed: (error) =>
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'google-drive-lease-renewal',
          message: `Google Drive sync could not renew its lease on connection ${connection.id}`,
          error,
        }),
      onLost: () => stop.abort('lease_lost'),
    });
    const giveBack = async () => {
      stop.abort('shutdown');
      letGo();
      await this.connections
        .finishSync(connection.id, token, {
          ...soFar(pass),
          sync_due_at: this.in(0),
        })
        .catch((error: unknown) =>
          reportCaughtFailure(this.logger, {
            level: 'warning',
            site: 'google-drive-give-back',
            message: `Google Drive sync could not give back connection ${connection.id}; it is tried again once its lease runs out`,
            error,
          }),
        );
    };
    this.giveBacks.add(giveBack);
    try {
      // Claimed as this server began to stop.
      if (this.stopping) await giveBack();
      stop.signal.throwIfAborted();
      if (cleaningUp) {
        await this.removeDocuments(
          connection.chapter_id,
          await this.documents.findDriveCopies(connection.chapter_id),
          stop.signal,
        );
        await this.removeSyncedFolders(
          connection.chapter_id,
          () => true,
          stop.signal,
        );
        await this.connections.delete(connection.id);
        return 'disconnected';
      }
      return await this.sync(connection, pass, now, stop.signal);
    } catch (error) {
      if (stop.signal.aborted) {
        noteOnRow({ code: String(stop.signal.reason) });
        // Still this pass's when the officer disconnected, and the cleanup
        // waits for it. A give-back has released it already.
        if (!this.stopping) {
          await this.connections
            .releaseLease(connection.id, token)
            .catch(() => {});
        }
        return 'stopped';
      }
      return await this.afterFailure(connection, pass, error);
    } finally {
      letGo();
      this.giveBacks.delete(giveBack);
      // Calls still waiting to be tried again have nothing to go on with.
      stop.abort('ended');
    }
  }

  /** Writes why a pass broke, and when it is tried again. */
  private async afterFailure(
    connection: ChapterDriveConnection,
    pass: Pass,
    error: unknown,
  ): Promise<DriveSyncOutcome> {
    const { token } = pass;
    if (error instanceof GoogleDriveApiError) {
      if (error.outOfReach) {
        noteOnRow({ code: 'no_access' });
        await this.connections.finishSync(connection.id, token, {
          status: 'no_access',
          last_error: 'no_access',
        });
        return 'no_access';
      }
      const limited = error.kind === 'rate_limited';
      await this.connections.finishSync(connection.id, token, {
        ...soFar(pass),
        last_error: limited ? 'rate_limited' : error.reason,
        sync_due_at: this.in(TRY_AGAIN_MS),
      });
      if (limited) {
        noteOnRow({ code: 'rate_limited' });
        return 'rate_limited';
      }
    } else if (connection.status === 'disconnecting') {
      // Released, a disconnecting row is claimed again on the next tick.
      await this.connections.releaseLease(connection.id, token).catch(() => {});
    } else {
      await this.connections
        .finishSync(connection.id, token, {
          ...soFar(pass),
          last_error: 'failed',
          sync_due_at: this.in(TRY_AGAIN_MS),
        })
        .catch(() => this.connections.releaseLease(connection.id, token))
        .catch(() => {});
    }
    throw error;
  }

  private async sync(
    connection: ChapterDriveConnection,
    pass: Pass,
    now: Date,
    signal: AbortSignal,
  ): Promise<DriveSyncOutcome> {
    const chapterId = connection.chapter_id;
    const startedAt = this.clock();
    const root = await this.patiently(signal, () =>
      this.drive.getItem(connection.folder_id),
    );
    if (root.mimeType !== GOOGLE_DRIVE_FOLDER_MIME) {
      throw new GoogleDriveApiError('not_found', null, 'not_a_folder');
    }

    // A folder two chapters' trees hold is the first's to connect it (#5185).
    // One connected after this chapter's was moved in here in Drive since.
    const theirs = new Set<string>();
    const movedIn = new Set<string>();
    const connectedAt = Date.parse(connection.created_at);
    for (const other of await this.connections.foldersConnectedElsewhere(
      chapterId,
    )) {
      const first = Date.parse(other.created_at) < connectedAt;
      (first ? theirs : movedIn).add(other.folder_id);
    }
    const tree = await readDriveTree(
      root,
      (id) => this.patiently(signal, () => this.drive.listChildren(id)),
      {
        folders: theirs,
        files: await this.documents.findLinkedDriveFileIds(chapterId),
      },
    );
    const listedMs = this.clock() - startedAt;
    const complete = tree.unopened.size === 0;
    // Folders first: a rename re-files the copies in it, so they are read
    // after.
    const filedIn = await this.syncFolders(connection, tree, signal);
    const lists = new Map(
      (await this.folders.findByChapter(chapterId)).map((folder) => [
        folder.name,
        folder.who_can_see ?? null,
      ]),
    );
    const existing = await this.documents.findDriveCopies(chapterId);
    const byFile = new Map(
      existing.map((doc) => [doc.drive_file_id as string, doc]),
    );
    const wanted = new Set(tree.files.map((file) => file.item.id));

    // Copies of files that left the folder (or turned unsupported) go first,
    // so a file moved between subfolders is never filed twice. A tree read
    // only in part can't tell a file that left from one it didn't reach, so
    // its copies stay until a full read.
    const gone = complete
      ? existing.filter((doc) => !wanted.has(doc.drive_file_id as string))
      : [];
    await this.removeDocuments(chapterId, gone, signal);

    let filed = 0;
    const toCopy: { file: PlannedFile; folder: ChapterDocumentFolder }[] = [];
    for (const file of tree.files) {
      signal.throwIfAborted();
      const copy = byFile.get(file.item.id);
      // A folder it couldn't make this pass (a name race) waits for the
      // next; the copy stays as it is meanwhile.
      const folder = filedIn.get(file.folderDriveId);
      if (!folder) continue;
      if (copy && sameInstant(copy.drive_modified_at, file.item.modifiedTime)) {
        await this.refile(chapterId, copy, file, place(copy, folder, lists));
        filed += 1;
      } else {
        toCopy.push({ file, folder });
      }
    }

    let copied = 0;
    let refused = 0;
    let unreadable = 0;
    let more = false;
    let failed = 0;
    let failedInARow = 0;
    let failure: GoogleDriveApiError | null = null;
    const copyingSince = this.clock();
    // In a fresh order each pass, so files Google keeps refusing can't hold
    // the same place ahead of readable ones pass after pass.
    for (const { file, folder } of shuffled(toCopy)) {
      pass.filed = filed;
      const copy = byFile.get(file.item.id);
      const outOfTime = this.clock() - copyingSince >= DRIVE_COPY_TIME_MS;
      if (outOfTime || refused + failed >= DRIVE_REFUSALS_MAX) {
        // Past the refusals, another pass at once only while passes still
        // bring files in: it may be that refused ones are all that's left.
        if (outOfTime || copied > 0) more = true;
        if (copy) filed += 1;
        else if (!outOfTime) unreadable += 1;
        continue;
      }
      let ok: boolean;
      try {
        ok = await this.copy(
          connection,
          file,
          copy ?? null,
          copy
            ? place(copy, folder, lists)
            : { folder: folder.name, held: null },
          signal,
          failedInARow < DRIVE_FAILURES_IN_A_ROW,
        );
        failedInARow = 0;
      } catch (error) {
        if (!(error instanceof GoogleDriveApiError) || error.kind !== 'failed')
          throw error;
        // Google can fail on a file for days. It waits for the next pass, its
        // last copy kept, and doesn't hold up the others or end the pass.
        failure = error;
        failedInARow += 1;
        failed += 1;
        if (copy) filed += 1;
        else unreadable += 1;
        continue;
      }
      if (ok) {
        copied += 1;
        filed += 1;
        continue;
      }
      refused += 1;
      unreadable += 1;
      // Unreadable now (too big after an edit, or Google refused it): the
      // stale copy goes rather than standing in for the current file.
      if (copy) await this.removeDocuments(chapterId, [copy], signal);
    }

    // Folders Drive no longer has go once their copies have: anything else
    // filed there moves to the top level with the folder's list.
    if (complete) {
      const read = new Set(tree.folders.map((folder) => folder.driveId));
      await this.removeSyncedFolders(
        chapterId,
        (folder) => !read.has(folder.drive_folder_id as string),
        signal,
      );
    }

    await this.connections.finishSync(connection.id, pass.token, {
      status: 'active',
      folder_name: root.name || connection.folder_name,
      last_synced_at: now.toISOString(),
      last_error: failure?.reason ?? null,
      synced_count: filed,
      skipped_count: tree.skipped + unreadable,
      folders_left_out: tree.unopened.size,
      folders_elsewhere:
        tree.elsewhere +
        tree.folders.filter((folder) => movedIn.has(folder.driveId)).length,
      // Due from now, not from when it was claimed: chapters that came due
      // while this one copied go first.
      ...(more ? { sync_due_at: this.in(0) } : {}),
    });
    // A few files it can't do are the row's to say; every one is Google's.
    if (copied === 0 && failed > DRIVE_FAILURES_IN_A_ROW) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'google-drive-copies',
        message: `Google Drive failed on all ${failed} files it was asked for on connection ${connection.id}; they are tried again in 15 minutes`,
        error: failure,
      });
    }
    record('drive', {
      folders: tree.folders.length,
      files: tree.files.length,
      unopened: tree.unopened.size,
      listed_ms: listedMs,
      copied,
      refused,
      failed,
      removed: gone.length,
      more,
    });
    return more ? 'more' : 'synced';
  }

  /** An ISO time `ms` from now. */
  private in(ms: number): string {
    return new Date(this.clock() + ms).toISOString();
  }

  /**
   * One Drive call, tried again while its trouble may pass. Not `patient`,
   * only when told to slow down.
   */
  private async patiently<T>(
    signal: AbortSignal,
    call: () => Promise<T>,
    patient = true,
  ): Promise<T> {
    for (let tries = 0; ; tries += 1) {
      signal.throwIfAborted();
      try {
        return await call();
      } catch (error) {
        if (tries >= RETRY_WAITS_MS.length || !mayPass(error, patient)) {
          throw error;
        }
        // Apart, so calls told to slow down together don't all come back at
        // once.
        await this.wait(RETRY_WAITS_MS[tries] + Math.random() * 1_000);
      }
    }
  }

  /**
   * The Frapp folder for each Drive folder read, by Drive id: renamed to
   * follow Drive (its list kept), or made with its parent's list (the
   * connected folder's with the connection's). A subfolder's name is its
   * path, since Documents folders don't nest. A name another folder holds
   * gets a number. One Google wouldn't open isn't made: it would look empty.
   */
  private async syncFolders(
    connection: ChapterDriveConnection,
    { folders: planned, unopened }: DriveTree,
    signal: AbortSignal,
  ): Promise<Map<string, ChapterDocumentFolder>> {
    const chapterId = connection.chapter_id;
    const all = await this.folders.findByChapter(chapterId);
    const byDrive = new Map(
      all
        .filter((folder) => folder.drive_folder_id !== null)
        .map((folder) => [folder.drive_folder_id as string, folder]),
    );
    const taken = new Set(all.map((folder) => folder.name));
    let nextOrder =
      all.reduce((max, folder) => Math.max(max, folder.sort_order), -1) + 1;
    const out = new Map<string, ChapterDocumentFolder>();
    for (const folder of planned) {
      signal.throwIfAborted();
      const parent =
        folder.parentDriveId === null ? null : out.get(folder.parentDriveId);
      if (parent === undefined) continue;
      const wanted = folderPath(parent?.name ?? null, folder.path);
      let existing = byDrive.get(folder.driveId);
      if (existing) {
        // Moved in Drive, or synced before Frapp kept where a folder sits:
        // who can open it there follows from this (#6598).
        if (existing.drive_parent_id !== folder.parentDriveId) {
          existing = await this.folders.update(existing.id, chapterId, {
            drive_parent_id: folder.parentDriveId,
          });
        }
        taken.delete(existing.name);
        const name = freeName(wanted, taken);
        taken.add(name);
        if (name === existing.name) {
          out.set(folder.driveId, existing);
          continue;
        }
        try {
          const renamed = await this.folders.rename(
            existing.id,
            chapterId,
            name,
          );
          if (renamed) out.set(folder.driveId, renamed);
        } catch (error) {
          // Someone took the name between the read and the write: keep the
          // folder under its old name, and the next pass tries again.
          if (!isUniqueViolation(error)) throw error;
          out.set(folder.driveId, existing);
        }
        continue;
      }
      if (unopened.has(folder.driveId)) continue;
      const name = freeName(wanted, taken);
      taken.add(name);
      try {
        const made =
          parent === null
            ? await this.folders.create({
                chapter_id: chapterId,
                name,
                sort_order: nextOrder,
                who_can_see: connection.who_can_see,
                drive_folder_id: folder.driveId,
              })
            : // With its parent's lists (#6449) as they are now: an officer
              // may have closed it since this pass read it.
              await this.folders.createSyncedInside(
                parent.id,
                chapterId,
                name,
                nextOrder,
                folder.driveId,
              );
        // None when its parent was deleted meanwhile; the next pass starts
        // over from there.
        if (!made) continue;
        out.set(folder.driveId, made);
        nextOrder += 1;
      } catch (error) {
        // Someone named a folder this between the read and the write; the
        // next pass picks another name. Its files wait for it.
        if (!isUniqueViolation(error)) throw error;
      }
    }
    return out;
  }

  /** Deletes the synced folders `which` picks, moving anything left in them. */
  private async removeSyncedFolders(
    chapterId: string,
    which: (folder: ChapterDocumentFolder) => boolean,
    signal: AbortSignal,
  ): Promise<void> {
    const synced = (await this.folders.findByChapter(chapterId)).filter(
      (folder) => folder.drive_folder_id !== null && which(folder),
    );
    for (const folder of synced) {
      signal.throwIfAborted();
      await this.folders.deleteMovingDocuments(folder.id, chapterId);
    }
  }

  /** Brings a copy's name, folder and link up to date without re-copying it. */
  private async refile(
    chapterId: string,
    copy: ChapterDocument,
    file: PlannedFile,
    placement: Placement,
  ): Promise<void> {
    if (
      copy.title === file.title &&
      copy.folder === placement.folder &&
      copy.drive_held_folder_id === placement.held &&
      copy.drive_url === file.item.webViewLink
    ) {
      return;
    }
    await this.documents.updateDriveCopy(copy.id, chapterId, {
      title: file.title,
      folder: placement.folder,
      drive_held_folder_id: placement.held,
      drive_url: file.item.webViewLink,
    });
  }

  /**
   * Copies one file into storage and files it (or replaces an older copy).
   * False when Google won't hand it over, or it is too big: it is skipped.
   */
  private async copy(
    connection: ChapterDriveConnection,
    file: PlannedFile,
    previous: ChapterDocument | null,
    placement: Placement,
    signal: AbortSignal,
    patient: boolean,
  ): Promise<boolean> {
    const chapterId = connection.chapter_id;
    let bytes: Uint8Array;
    try {
      bytes = await this.patiently(
        signal,
        () =>
          file.exportMime
            ? this.drive.exportAs(
                file.item.id,
                file.exportMime,
                MAX_UPLOAD_BYTES,
              )
            : this.drive.download(file.item.id, MAX_UPLOAD_BYTES),
        patient,
      );
    } catch (error) {
      if (
        error instanceof GoogleDriveApiError &&
        (error.kind === 'too_large' || error.outOfReach)
      ) {
        return false;
      }
      throw error;
    }
    // A download can outlast the lease's end: nothing is filed after it.
    signal.throwIfAborted();

    const storagePath = driveCopyPath(chapterId, file.filename);
    // A photo filed from Drive keeps no location either (#6470); the row
    // records the size of what is stored.
    const filed = withoutPhotoMetadata(bytes);
    await this.storage.uploadFile(
      DOCUMENTS_BUCKET,
      storagePath,
      filed,
      file.contentType,
    );
    if (previous) {
      await this.documents.updateDriveCopy(previous.id, chapterId, {
        title: file.title,
        folder: placement.folder,
        drive_held_folder_id: placement.held,
        storage_path: storagePath,
        content_type: file.contentType,
        byte_size: filed.byteLength,
        drive_modified_at: file.item.modifiedTime,
        drive_url: file.item.webViewLink,
      });
      // A Drive copy always has a stored file; only a meeting's minutes row
      // has none (#5949).
      if (previous.storage_path !== null) {
        await this.storage
          .deleteFiles(
            DOCUMENTS_BUCKET,
            documentObjectPaths(previous.storage_path),
          )
          .catch((error: unknown) =>
            this.logger.warn(
              `Could not remove a replaced Drive copy's old file: ${toReportableError(error).message}`,
            ),
          );
      }
      return true;
    }
    try {
      await this.documents.create({
        chapter_id: chapterId,
        title: file.title,
        description: null,
        folder: placement.folder,
        storage_path: storagePath,
        uploaded_by: connection.connected_by,
        content_type: file.contentType,
        byte_size: filed.byteLength,
        document_type: null,
        effective_date: null,
        drive_file_id: file.item.id,
        drive_modified_at: file.item.modifiedTime,
        drive_url: file.item.webViewLink,
      });
    } catch (error) {
      // A member linked this file (#5434) after the pass read its list: the
      // link keeps it, and this copy goes.
      if (!isUniqueViolation(error)) throw error;
      await this.storage
        .deleteFile(DOCUMENTS_BUCKET, storagePath)
        .catch(() => {});
      return false;
    }
    return true;
  }

  /** Deletes copies and their stored files, a batch at a time. */
  private async removeDocuments(
    chapterId: string,
    copies: ChapterDocument[],
    signal: AbortSignal,
  ): Promise<void> {
    for (let from = 0; from < copies.length; from += REMOVE_BATCH) {
      signal.throwIfAborted();
      const batch = copies.slice(from, from + REMOVE_BATCH);
      // Rows first: a row whose object is gone would show a broken file, while
      // an object whose row is gone is only storage nobody can reach.
      await this.documents.deleteMany(
        batch.map((copy) => copy.id),
        chapterId,
      );
      await this.storage
        .deleteFiles(
          DOCUMENTS_BUCKET,
          batch.flatMap((copy) =>
            copy.storage_path !== null
              ? documentObjectPaths(copy.storage_path)
              : [],
          ),
        )
        .catch((error: unknown) =>
          this.logger.warn(
            `Could not remove ${batch.length} Drive copy file(s): ${toReportableError(error).message}`,
          ),
        );
    }
  }
}

/** One pass over a connection, under the claim that started it. */
interface Pass {
  token: string;
  /** Files in Documents so far, once it has compared what's there. */
  filed: number | null;
}

/** What a pass not finished yet can already say: how many files are in. */
function soFar(pass: Pass): { synced_count?: number } {
  return pass.filed === null ? {} : { synced_count: pass.filed };
}

/** Whether the same call may go through in a moment. */
function mayPass(error: unknown, patient: boolean): boolean {
  return (
    error instanceof GoogleDriveApiError &&
    (error.kind === 'rate_limited' ||
      // No answer at all, or Google's own fault.
      (patient &&
        error.kind === 'failed' &&
        (error.status === null || error.status >= 500)))
  );
}

/** Where a copy goes, and the folder Drive wanted when it was held back. */
interface Placement {
  folder: string | null;
  held: string | null;
}

/**
 * Where a copy already in Documents goes when Drive files it in `target`:
 * there, unless more people may see `target` than see the folder it is in
 * now. Then it stays, and `held` names `target` for a manager to open up.
 * A copy at the top level, or in a folder no row claims, is open to the
 * chapter already, so any folder is no wider.
 */
function place(
  copy: ChapterDocument,
  target: ChapterDocumentFolder,
  lists: ReadonlyMap<string, string[] | null>,
): Placement {
  if (copy.folder === target.name) {
    return { folder: target.name, held: null };
  }
  const current =
    copy.folder === null ? null : (lists.get(copy.folder) ?? null);
  if (listNoWiderThan(target.who_can_see, current)) {
    return { folder: target.name, held: null };
  }
  return { folder: copy.folder, held: target.id };
}

/**
 * A synced folder's name: its parent's Frapp name and its own, which is its
 * path from the connected folder. A path too long for a folder name is built
 * from its Drive names instead: the connected folder's first, then as many of
 * the last as fit, with "…" between ("Chapter files / … / 2025 / Flyers"), so
 * deep folders stay told apart by their own names rather than cut mid-path.
 * `path` is the Drive names from the connected folder down, itself last; a
 * name is never split, even one holding " / ".
 */
export function folderPath(parent: string | null, path: string[]): string {
  const own = path[path.length - 1] ?? '';
  const full =
    parent === null ? own : `${parent}${DOCUMENT_FOLDER_PATH_SEPARATOR}${own}`;
  if (full.length <= FOLDER_NAME_MAX || path.length < 2) {
    return full.slice(0, FOLDER_NAME_MAX).trim();
  }
  // The connected folder's name gives way first when it is long, so a deep
  // folder's own name always shows.
  const head = path[0].slice(0, 40).trim();
  const tail: string[] = [];
  for (let i = path.length - 1; i > 0; i -= 1) {
    const candidate = [head, ELLIPSIS, path[i], ...tail].join(
      DOCUMENT_FOLDER_PATH_SEPARATOR,
    );
    // Room is left for a " (2)", so a number never cuts its own name.
    if (candidate.length > SHORTENED_MAX) break;
    tail.unshift(path[i]);
  }
  if (tail.length === 0) {
    // Its own name alone is too long to fit beside the head: it is cut.
    return [head, ELLIPSIS, own]
      .join(DOCUMENT_FOLDER_PATH_SEPARATOR)
      .slice(0, SHORTENED_MAX)
      .trim();
  }
  // Nothing was dropped between the head and the tail: no "…" is needed.
  if (tail.length === path.length - 1)
    return [head, ...tail].join(DOCUMENT_FOLDER_PATH_SEPARATOR);
  return [head, ELLIPSIS, ...tail].join(DOCUMENT_FOLDER_PATH_SEPARATOR);
}

/** `wanted`, or `wanted (2)` and up when another folder has the name. */
function freeName(wanted: string, taken: ReadonlySet<string>): string {
  if (!taken.has(wanted)) return wanted;
  for (let n = 2; ; n += 1) {
    const suffix = ` (${n})`;
    const name = `${wanted.slice(0, FOLDER_NAME_MAX - suffix.length).trim()}${suffix}`;
    if (!taken.has(name)) return name;
  }
}

function shuffled<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Where a new copy of a Drive file is stored. */
export function driveCopyPath(chapterId: string, filename: string): string {
  return chapterUploadKey(`chapters/${chapterId}/documents/`, filename)
    .storagePath;
}

/** Postgres hands back `+00:00` where Drive wrote `.000Z`: compare instants. */
export function sameInstant(stored: string | null, drive: string): boolean {
  if (!stored || !drive) return false;
  const a = Date.parse(stored);
  return !Number.isNaN(a) && a === Date.parse(drive);
}
