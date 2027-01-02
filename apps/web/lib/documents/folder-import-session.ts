/**
 * One Documents folder import (#2242): the files an officer dropped or
 * picked, checked on the device, suggested a folder, type and title each, and
 * filed when they press Import.
 *
 * Nothing reaches the server before Import. The check (type, size, the same
 * bytes twice in this import, a likely copy already in Documents) runs here.
 * Import then sends every kept file through the existing signed uploads, a
 * few at a time, and files each document as its upload lands, so a document
 * exists only once its file does. There is no server-side draft, so a tab
 * closed mid-import keeps what was filed and loses the rest (a later import
 * of the same folder flags what's already in Documents).
 *
 * The files ride the shared bulk upload queue (`lib/bulk-upload/queue.ts`):
 * its prepare step hashes each file, two at a time so a large folder never
 * sits in memory, and keeps only the hash; its finish step streams the file
 * from disk to storage. Upload links and filing go through the 25-file batch
 * routes (`createBatcher`), with a wait and a retry when the API says to slow
 * down.
 */
import { serverMessageOf, statusOf } from "@repo/api-sdk";
import { countsAsUnsaved } from "@repo/chat-core/unsaved-work";
import { errorCopy, MemberFacingError } from "@repo/hooks/error-copy";
import { onDropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { countsPickedFiles } from "@repo/hooks/picked-files";
import { signedUploadTimeoutMs } from "@repo/hooks/put-signed-upload";
import { waitOutRateLimit } from "@repo/hooks/rate-limit-waits";
import { UPLOAD_WORDS } from "@repo/hooks/resource-upload";
import {
  BulkUploadQueue,
  type QueueItem,
  type QueueSnapshot,
} from "@/lib/bulk-upload/queue";
import { createBatcher } from "@repo/hooks/upload-batcher";
import { relativePath } from "@/lib/bulk-upload/collect-files";
import { sha256Hex } from "@/lib/bulk-upload/hash";
import {
  checkImportFile,
  findInLibrary,
  suggestForImport,
  type DuplicateReason,
  type ImportSuggestion,
  type LeftOutReason,
} from "@/lib/documents/folder-import";

export type Prepared = { hash: string };

/**
 * The folder a file goes to. One the chapter has is held by its id, since it
 * can be renamed or deleted beside the import; `name` is what it was called as
 * it was picked. With no id it is a new folder of that name, or the top (`""`).
 */
export type ImportFolder = { id: string | null; name: string };

/** One of the chapter's folders as it is called now. */
type ChapterFolder = { id: string; name: string };

/** What a file says whose folder has gone, as Upload says it. */
export const IMPORT_FOLDER_GONE = UPLOAD_WORDS.folderGoneTo(null);

/** The top of Resources: in no folder. */
export const IMPORT_TOP: ImportFolder = { id: null, name: "" };

/**
 * Where a file picked for `folder` goes by the chapter's folders as they are:
 * a renamed one under its new name, and the top for one that has `gone`.
 */
export function importFolderNow(
  folder: ImportFolder,
  folders: readonly ChapterFolder[],
): { into: ImportFolder; gone: boolean } {
  if (folder.id === null) {
    const own = folders.find(({ name }) => name === folder.name);
    return { into: own ?? folder, gone: false };
  }
  const own = folders.find(({ id }) => id === folder.id);
  return { into: own ?? IMPORT_TOP, gone: !own };
}

export type Submission = {
  title: string;
  documentType: string;
  folder: ImportFolder;
  contentType: string;
};

export type MintRequest = {
  filename: string;
  content_type: string;
  size_bytes: number;
};
export type MintTicket = { upload_url: string; storage_path: string };
export type ConfirmRequest = {
  storage_path: string;
  title: string;
  folder?: string;
  document_type?: string;
  content_type: string;
  byte_size: number;
};
type ConfirmResult = { storage_path: string; error?: string };

export type ImportDeps = {
  mint: (files: MintRequest[]) => Promise<MintTicket[]>;
  /**
   * The file's PUT, given up on after `timeoutMs`, so an upload the network
   * never answers fails with Retry instead of reading "Uploading" for as long
   * as the tab is open (#5402). `signal` aborts when the queue drops the
   * upload.
   */
  put: (job: {
    url: string;
    file: File;
    contentType: string;
    signal: AbortSignal;
    timeoutMs: number;
  }) => Promise<void>;
  confirm: (documents: ConfirmRequest[]) => Promise<ConfirmResult[]>;
  /** What a folder is called as a file is filed in it (`useFolderNameNow`). */
  folderNameNow: (id: string | null) => Promise<string | null | undefined>;
  /** Throws when the chapter or account the import began in has changed. */
  assertChapter: () => void | Promise<void>;
  /**
   * Called with the 429 the import stops waiting out (#5939). The mint and
   * confirm mutations mark their 429s as retried, so the query-error reporter
   * leaves every one out; this is how the one nobody retries still reaches
   * Sentry.
   */
  onRateLimitGaveUp?: (error: unknown) => void;
  /** Called whenever the import has nothing left uploading: to refresh the library, and to say so. */
  onSettled?: () => void;
  sleep?: (ms: number) => Promise<void>;
  /** How long filing waits for a batch to fill (tests shorten it). */
  confirmWaitMs?: number;
};

/** What the officer sees and edits for one file. */
export type ImportRow = {
  id: string;
  path: string;
  file: File;
  contentType: string;
  suggestion: ImportSuggestion;
  title: string;
  documentType: string;
  folder: ImportFolder;
  /** Set once the officer ticks or unticks it; else the default applies. */
  include?: boolean;
  /** Title of the library document this file looks like. */
  inLibrary?: string;
};

export type LeftOut = { path: string; reason: LeftOutReason };

export type ImportView = {
  rows: readonly ImportRow[];
  leftOut: readonly LeftOut[];
  /** Files the walk counted but couldn't read. */
  unreadable: number;
  queue: QueueSnapshot<Prepared, Submission>;
  applied: boolean;
};

export type ImportContext = Pick<
  Parameters<typeof suggestForImport>[1],
  "typeOptions"
> & {
  folders: readonly ChapterFolder[];
  documents: ReadonlyArray<
    Parameters<typeof suggestForImport>[1]["documents"][number] & {
      title: string;
      storage_path: string;
      byte_size: number | null;
    }
  >;
};

/** What a failed file says when nothing more specific is known. */
const FOLDER_IMPORT_FAILED = "This one didn't upload. Retry it.";

/** Uploads in flight at once. */
const MAX_FINISHING = 6;
/** Files hashed at once, so only these are ever read into memory. */
const MAX_HASHING = 2;
/**
 * Files per batch call: the API's `DOCUMENT_BATCH_MAX`. Both batch routes
 * allow 10 calls a minute, so links are minted ahead in full batches at
 * Import, and filing waits a few seconds for a batch to fill rather than
 * spending a call per finished upload.
 */
const BATCH_MAX = 25;
const CONFIRM_WAIT_MS = 6_000;

/**
 * What one file's upload has done so far. A retry picks up from here: it
 * reuses the minted link (the same storage path), skips the PUT once the bytes
 * are stored, and files that path again, which the API answers with the
 * document it already filed. So a retry after a lost or failed filing call
 * never files a file twice. A file whose folder had gone goes to the top on a
 * retry, as it said it would.
 */
type Progress = {
  ticket?: Promise<MintTicket>;
  stored?: boolean;
  folderGone?: boolean;
};

export class FolderImport {
  private rows: ImportRow[] = [];
  private leftOut: LeftOut[] = [];
  private unreadable = 0;
  private applied = false;
  private view: ImportView;
  private listeners = new Set<() => void>();
  private progress = new WeakMap<File, Progress>();
  private readonly mintBatch: (items: MintRequest[]) => Promise<MintTicket[]>;
  private readonly mintOne: { add: (item: MintRequest) => Promise<MintTicket> };
  private wasBusy = false;
  readonly queue: BulkUploadQueue<Prepared, Submission>;

  constructor(private readonly deps: ImportDeps) {
    // A batch the API refused with 429 waits and is sent again.
    const patiently =
      <In, Out>(run: (items: In[]) => Promise<Out[]>) =>
      (items: In[]) =>
        waitOutRateLimit(() => run(items), {
          sleep: deps.sleep,
          beforeEach: deps.assertChapter,
          onGaveUp: deps.onRateLimitGaveUp,
        });
    this.mintBatch = patiently(deps.mint);
    // A retry whose link was lost mints it alone; Import mints the rest ahead.
    this.mintOne = createBatcher(this.mintBatch, { max: BATCH_MAX });
    const confirm = createBatcher(patiently(deps.confirm), {
      max: BATCH_MAX,
      waitMs: deps.confirmWaitMs ?? CONFIRM_WAIT_MS,
    });

    this.queue = new BulkUploadQueue<Prepared, Submission>({
      maxPreparing: MAX_HASHING,
      maxFinishing: MAX_FINISHING,
      prepare: async (file) => ({
        hash: await sha256Hex(new Uint8Array(await file.arrayBuffer())),
      }),
      finish: async ({ file, submission, signal }) => {
        const progress = this.progressOf(file);
        progress.ticket ??= this.mintOne.add(mintRequest(file, submission));
        let ticket: MintTicket;
        try {
          ticket = await progress.ticket;
        } catch (error) {
          progress.ticket = undefined;
          throw error;
        }
        if (!progress.stored) {
          await deps.assertChapter();
          try {
            await deps.put({
              url: ticket.upload_url,
              file,
              contentType: submission.contentType,
              signal,
              // The uploads running side by side share the link.
              timeoutMs: signedUploadTimeoutMs(file.size, MAX_FINISHING),
            });
          } catch (error) {
            // A link that stopped working (it expires) is minted afresh on
            // retry; nothing was stored under it.
            progress.ticket = undefined;
            throw error;
          }
          progress.stored = true;
        }
        const folder = await this.folderNow(submission.folder, progress);
        const result = await confirm.add({
          storage_path: ticket.storage_path,
          title: submission.title,
          ...(folder ? { folder } : {}),
          ...(submission.documentType
            ? { document_type: submission.documentType }
            : {}),
          content_type: submission.contentType,
          byte_size: file.size,
        });
        if (result.error) throw new MemberFacingError(result.error);
      },
      describeError: (error) =>
        error instanceof MemberFacingError
          ? error.message
          : statusOf(error) === 429
            ? "Documents is busy. Retry this one in a minute."
            : statusOf(error) === undefined
              ? // A failure with no answer (a dropped connection, a PUT that
                // timed out) is worded by the shared map: its own message is
                // the browser's ("Failed to fetch"), not a member's.
                errorCopy(error, FOLDER_IMPORT_FAILED)
              : (serverMessageOf(error) ?? FOLDER_IMPORT_FAILED),
    });
    this.view = this.build();
    this.queue.subscribe(() => this.publish());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): ImportView => this.view;

  /** Checks the files and adds the ones Documents takes, with suggestions. */
  add(files: readonly File[], context: ImportContext, unreadable = 0): void {
    const kept: File[] = [];
    const added: ImportRow[] = [];
    const named = {
      ...context,
      folders: context.folders.map(({ name }) => name),
    };
    for (const file of files) {
      const path = relativePath(file);
      const checked = checkImportFile(file);
      if (!checked.ok) {
        this.leftOut.push({ path, reason: checked.reason });
        continue;
      }
      kept.push(file);
      const suggestion = suggestForImport(path, named);
      added.push({
        id: "",
        path,
        file,
        contentType: checked.contentType,
        suggestion,
        title: suggestion.title,
        documentType: suggestion.documentType,
        folder: importFolderNow(
          { id: null, name: suggestion.folder },
          context.folders,
        ).into,
        inLibrary: findInLibrary(file, context.documents)?.title,
      });
    }
    this.unreadable += unreadable;
    const before = new Set(this.queue.getSnapshot().items.map((it) => it.id));
    this.queue.add(kept);
    // The queue names its items; pair each new one with its row by file.
    const ids = new Map(
      this.queue
        .getSnapshot()
        .items.filter((it) => !before.has(it.id))
        .map((it) => [it.file, it.id]),
    );
    // A new array, so anything memoised on the last view sees the change.
    this.rows = [
      ...this.rows,
      ...added.map((row) => ({ ...row, id: ids.get(row.file) ?? "" })),
    ];
    this.publish();
  }

  /** Edits one file's title, type or whether it's imported. */
  update(
    id: string,
    patch: Partial<Pick<ImportRow, "title" | "documentType" | "include">>,
  ): void {
    this.rows = this.rows.map((row) =>
      row.id === id ? { ...row, ...patch } : row,
    );
    this.publish();
  }

  /** Moves the files `ids` (a group) into `to`. */
  moveGroup(ids: readonly string[], to: ImportFolder): void {
    const moved = new Set(ids);
    this.rows = this.rows.map((row) =>
      moved.has(row.id) ? { ...row, folder: to } : row,
    );
    this.publish();
  }

  /**
   * Sends every kept, checked file on to upload and filing. A file that
   * couldn't be read, or that the officer left out, leaves the import here,
   * so the progress that follows counts only what is uploading. `folders` are
   * the chapter's as the review showed them.
   */
  apply(folders: ImportContext["folders"]): number {
    const items = new Map(
      this.queue.getSnapshot().items.map((it) => [it.id, it]),
    );
    const duplicates = duplicateReasons(this.rows, this.view.queue);
    const jobs: { id: string; file: File; submission: Submission }[] = [];
    for (const row of this.rows) {
      const item = items.get(row.id);
      if (!item) continue;
      if (item.status !== "ready" || !isIncluded(row, duplicates.get(row.id))) {
        this.queue.remove(row.id);
        continue;
      }
      jobs.push({
        id: row.id,
        file: row.file,
        submission: {
          title: row.title.trim() || row.suggestion.title,
          documentType: row.documentType.trim(),
          folder: importFolderNow(row.folder, folders).into,
          contentType: row.contentType,
        },
      });
    }
    this.mintAhead(jobs);
    for (const job of jobs) this.queue.submit(job.id, job.submission);
    this.applied = true;
    this.publish();
    return jobs.length;
  }

  retry(id: string): void {
    this.queue.retry(id);
  }

  retryFailed(): void {
    for (const item of this.queue.getSnapshot().items) {
      if (item.status === "failed") this.queue.retry(item.id);
    }
  }

  discard(): void {
    this.queue.discard();
    this.progress = new WeakMap();
    this.rows = [];
    this.leftOut = [];
    this.unreadable = 0;
    this.applied = false;
    this.publish();
  }

  private publish(): void {
    this.view = this.build();
    this.watchBusy();
    for (const listener of this.listeners) listener();
  }

  /** Files with an upload still to finish (waiting or in flight). */
  pending(): number {
    return this.queue.pendingUploads();
  }

  /**
   * Says once the last upload has settled. Kept here rather than in the
   * panel, so leaving the Documents page changes nothing.
   */
  private watchBusy(): void {
    const busy = this.queue.pendingUploads() > 0;
    if (this.wasBusy && !busy) this.deps.onSettled?.();
    this.wasBusy = busy;
  }

  /**
   * The name to file under as it is now, `""` for the top. The API makes a
   * folder of any name it doesn't know, so an old one would bring back a
   * folder someone had renamed or deleted.
   */
  private async folderNow(
    { id, name }: ImportFolder,
    progress: Progress,
  ): Promise<string> {
    if (id === null) return name.trim();
    if (progress.folderGone) return "";
    await this.deps.assertChapter();
    const now = await this.deps.folderNameNow(id);
    if (now) return now;
    progress.folderGone = true;
    throw new MemberFacingError(IMPORT_FOLDER_GONE);
  }

  private progressOf(file: File): Progress {
    let progress = this.progress.get(file);
    if (!progress) {
      progress = {};
      this.progress.set(file, progress);
    }
    return progress;
  }

  /**
   * Mints the links for the files about to upload ahead of time, a full
   * batch per call, so the uploads that follow don't each spend one.
   */
  private mintAhead(
    jobs: ReadonlyArray<{ file: File; submission: Submission }>,
  ): void {
    for (let i = 0; i < jobs.length; i += BATCH_MAX) {
      const chunk = jobs.slice(i, i + BATCH_MAX);
      const minted = this.mintBatch(
        chunk.map(({ file, submission }) => mintRequest(file, submission)),
      );
      chunk.forEach(({ file }, index) => {
        const ticket = minted.then((tickets) => {
          const entry = tickets[index];
          if (!entry)
            throw new Error("The server answered fewer links than asked.");
          return entry;
        });
        // Each file's upload awaits its own ticket, so a failed batch fails it
        // there (and a retry mints that file alone). Until then the ticket
        // has no handler, and a batch that fails first left every queued
        // file's ticket an unhandled rejection (FRAPP-WEB-Q); this catch is
        // on a branch, so the upload still sees the failure.
        ticket.catch(() => undefined);
        this.progressOf(file).ticket = ticket;
      });
    }
  }

  private build(): ImportView {
    return {
      rows: this.rows,
      leftOut: this.leftOut,
      unreadable: this.unreadable,
      queue: this.queue?.getSnapshot() ?? { items: [] },
      applied: this.applied,
    };
  }
}

/**
 * Why each row may be a copy: the same bytes earlier in this import (by
 * hash, once checked), or a likely copy already in Documents.
 */
export function duplicateReasons(
  rows: readonly ImportRow[],
  queue: QueueSnapshot<Prepared, Submission>,
): Map<string, DuplicateReason> {
  const byId = new Map<string, QueueItem<Prepared, Submission>>(
    queue.items.map((it) => [it.id, it]),
  );
  const seen = new Set<string>();
  const reasons = new Map<string, DuplicateReason>();
  for (const row of rows) {
    const hash = byId.get(row.id)?.prepared?.hash;
    if (hash && seen.has(hash)) reasons.set(row.id, "in-import");
    else if (row.inLibrary) reasons.set(row.id, "in-library");
    if (hash) seen.add(hash);
  }
  return reasons;
}

/** Copies start left out; the officer can tick one to import it anyway. */
export function isIncluded(
  row: ImportRow,
  duplicate: DuplicateReason | undefined,
): boolean {
  return row.include ?? duplicate === undefined;
}

function mintRequest(file: File, submission: Submission): MintRequest {
  return {
    filename: file.name,
    content_type: submission.contentType,
    size_bytes: file.size,
  };
}

/** Picked files that aren't in Resources: a review's, or an import's not all in. */
export function unsentFiles(view: ImportView): number {
  return view.applied
    ? view.queue.items.filter((item) => item.status !== "done").length
    : view.rows.length;
}

/*
  The import in progress, kept outside React so leaving the Documents page
  (which unmounts the panel) doesn't drop it: its uploads and its progress are
  there when the panel opens again. One at a time, for the chapter it began
  in, which it goes with.
*/
let current: { chapterId: string; run: FolderImport } | null = null;
const currentListeners = new Set<() => void>();
const held = () => (current ? unsentFiles(current.run.getSnapshot()) : 0);
const heldMoved = countsPickedFiles(held);
countsAsUnsaved(() => held() > 0);
onDropAllKeptDrafts(() => {
  const gone = current?.run;
  setFolderImport(null, null);
  // Whatever it was doing: an upload under way stops.
  gone?.discard();
});

export function subscribeFolderImport(listener: () => void): () => void {
  currentListeners.add(listener);
  return () => currentListeners.delete(listener);
}

/** The import for `chapterId`, if one is in progress or waiting for review. */
export function folderImportFor(chapterId: string | null): FolderImport | null {
  return current && current.chapterId === chapterId ? current.run : null;
}

export function setFolderImport(
  chapterId: string | null,
  run: FolderImport | null,
): void {
  if (current && current.run !== run && current.run.pending() === 0) {
    current.run.discard();
  }
  if (run && run !== current?.run) run.subscribe(heldMoved);
  current = run && chapterId ? { chapterId, run } : null;
  heldMoved();
  for (const listener of currentListeners) listener();
}
