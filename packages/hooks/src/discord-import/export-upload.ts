/**
 * The export upload's run: scan the picked folder's headers, then sign, PUT
 * and confirm every file, directly to storage.
 *
 * The bytes never touch the API: the browser asks for a signed URL per file
 * and PUTs to storage itself. That is what makes a multi-gigabyte archive
 * possible at all against an API instance sized in hundreds of megabytes.
 *
 * Moved out of today's `upload-step.tsx` (#7697) so today's step and the new
 * tree's (`apps/web/frapp/settings/discord-import/upload-step.tsx`) run one
 * implementation; each draws the progress it reports in its own look.
 */

import { errorCopy, type ErrorCopyOptions } from "../error-copy";
import { putSignedUpload, signedUploadTimeoutMs } from "../put-signed-upload";
import {
  PREAMBLE_READ_BYTES,
  isMediaFile,
  parseExportPreamble,
  toExportRelativePath,
} from "./export-preamble";
import type { StagedChannel, StagedExport } from "./staged";
import type { Tell } from "../use-failure-line";

/** How many PUTs run at once. Enough to saturate a link, few enough to watch. */
export const UPLOAD_CONCURRENCY = 4;

/** The API caps a mint request at 100; stay under it. */
export const MINT_BATCH = 100;

/**
 * The API caps `storage_paths` at 500 per confirm (`ConfirmDiscordUploadsDto`).
 * A real export with `--media` is thousands of files, so this MUST be chunked —
 * one unbatched call is a 400 that would leave every file unconfirmed and the
 * import permanently unstartable.
 */
export const CONFIRM_BATCH = 500;

/**
 * Consecutive refused mint batches before the run stops asking.
 *
 * One refusal is per-batch (a rejected file type, one oversized video). Three in
 * a row is the archive itself — the quota, or an import that stopped being
 * mutable — and every further batch would be refused identically while still
 * costing a round trip and a server-side re-sum of the whole manifest.
 */
export const MINT_FAILURES_BEFORE_STOP = 3;

/** The run's two fallback sentences, for a failure the server didn't word. */
export const EXPORT_UPLOAD_COPY = {
  mintRefused: "Some files could not be registered for upload.",
  failed: "The upload could not be completed. Pick the folder again to resume.",
} as const;

/** What `POST /discord-imports/:id/upload-urls` hands back per file. */
export interface UploadTicket {
  relative_path: string;
  storage_path: string;
  upload_url: string;
  content_type: string;
}

export interface UploadUrlRequest {
  id: string;
  files: {
    kind: "export" | "media";
    relative_path: string;
    content_type: string;
    byte_size: number;
    part_index?: number;
  }[];
}

export interface ConfirmUploadsRequest {
  id: string;
  storage_paths: string[];
}

/** What the run reports as it goes, for the step to draw. */
export interface ExportUploadProgress {
  /** Headers are being read; the counters start over. */
  reading: () => void;
  /** Uploading begins: this many files still to send. */
  uploading: (total: number) => void;
  /** These files were sent (or due) and did not land. */
  failed: (relativePaths: string[]) => void;
  /** This many more files are settled, landed or not. */
  settled: (count: number) => void;
  /** The server's latest reason for refusing to register files. */
  mintRefused: (reason: string) => void;
  /** How many files the run never sent, because it stopped early. */
  unattempted: (count: number) => void;
  /** A line to toast. */
  tell: Tell;
}

type PickedFile = File & { webkitRelativePath?: string };

/**
 * Upload a picked export folder and return what it staged. Throws only when
 * the confirm calls fail; the caller says that, and re-picking resumes.
 */
export async function uploadDiscordExport({
  files,
  importId,
  alreadyUploaded,
  requestUrls,
  confirmUploads,
  progress,
  errorOptions,
}: {
  files: readonly File[];
  importId: string;
  /** Relative paths the manifest already records as uploaded. */
  alreadyUploaded: ReadonlySet<string>;
  requestUrls: (vars: UploadUrlRequest) => Promise<UploadTicket[]>;
  confirmUploads: (vars: ConfirmUploadsRequest) => Promise<unknown>;
  progress: ExportUploadProgress;
  /** The Discord routes write their refusals for the officer reading them. */
  errorOptions?: ErrorCopyOptions;
}): Promise<StagedExport> {
  progress.reading();

  const channels = new Map<string, StagedChannel>();
  let guildName: string | null = null;
  let partIndex = 0;

  const staged: {
    file: File;
    kind: "export" | "media";
    relativePath: string;
    partIndex?: number;
  }[] = [];

  for (const file of files) {
    const relativePath = toExportRelativePath(
      (file as PickedFile).webkitRelativePath || file.name,
    );

    if (
      file.name.toLowerCase().endsWith(".json") &&
      !isMediaFile(relativePath)
    ) {
      // Only the header is read — a partition can be megabytes and there can
      // be hundreds of them.
      const head = await file.slice(0, PREAMBLE_READ_BYTES).text();
      const preamble = parseExportPreamble(head);
      if (preamble) {
        guildName = guildName ?? preamble.guildName;
        if (!channels.has(preamble.channelId)) {
          channels.set(preamble.channelId, {
            channelId: preamble.channelId,
            channelName: preamble.channelName,
            category: preamble.category,
          });
        }
      }
      staged.push({
        file,
        kind: "export",
        relativePath,
        partIndex: partIndex++,
      });
      continue;
    }

    staged.push({ file, kind: "media", relativePath });
  }

  // Resume rather than restart. Re-picking the folder after a partial upload
  // is the documented recovery, and on a 40 GB archive re-sending everything
  // would cost hours — so anything the manifest already records as landed is
  // skipped.
  const pending = staged.filter(
    (entry) => !alreadyUploaded.has(entry.relativePath),
  );
  const skipped = staged.length - pending.length;

  progress.uploading(pending.length);

  const landed: string[] = [];
  const failed: string[] = [];
  // The latest reason the server gave for refusing to mint, kept so the run
  // can end by SAYING it rather than reporting a silent failure count.
  let mintFailureReason: string | null = null;
  let consecutiveMintFailures = 0;
  // Files whose batch was actually sent. After an early break the rest were
  // never attempted, and they are still missing from the archive — counting
  // only the refused ones would report a 5,000-file archive stopped at batch 3
  // as "300 files did not upload".
  let attempted = 0;

  for (let i = 0; i < pending.length; i += MINT_BATCH) {
    const batch = pending.slice(i, i + MINT_BATCH);
    attempted += batch.length;
    let tickets: UploadTicket[];
    try {
      tickets = await requestUrls({
        id: importId,
        files: batch.map((entry) => ({
          kind: entry.kind,
          relative_path: entry.relativePath,
          content_type: entry.file.type || "application/octet-stream",
          byte_size: entry.file.size,
          part_index: entry.partIndex,
        })),
      });
    } catch (error) {
      // Recorded rather than rethrown, and that is the deliberate half.
      // Throwing from here skips the confirm loop below, so every object that
      // already PUT keeps `uploaded_at = null` — and `alreadyUploaded` is built
      // from exactly that column. Re-picking the folder would then re-send
      // everything from byte zero, only to be refused at the same batch.
      // Confirming what landed is what makes the refusal recoverable.
      //
      // The MOST RECENT reason, not the first: the stop below is caused by the
      // last three failures, so latching the first would blame one bad `.exe`
      // in batch 7 for a quota refusal at batch 300 (and hide the generic
      // advice too).
      mintFailureReason = errorCopy(
        error,
        EXPORT_UPLOAD_COPY.mintRefused,
        errorOptions,
      );
      progress.mintRefused(mintFailureReason);
      const paths = batch.map((entry) => entry.relativePath);
      failed.push(...paths);
      progress.failed(paths);
      progress.settled(batch.length);

      // Stop once the refusals are clearly about the archive rather than this
      // batch: a quota refusal is deterministic, and each further batch still
      // takes the chapter's advisory lock and re-sums the manifest before
      // saying no. Breaking (not throwing) keeps the confirm loop, so what
      // already landed stays resumable. Not on the FIRST failure: one
      // oversized video in five thousand must not strand every file after it.
      consecutiveMintFailures += 1;
      if (consecutiveMintFailures >= MINT_FAILURES_BEFORE_STOP) break;
      continue;
    }
    consecutiveMintFailures = 0;

    const byRelativePath = new Map(
      tickets.map((ticket) => [ticket.relative_path, ticket]),
    );

    // A bounded worker pool rather than Promise.all over the whole batch: 100
    // concurrent PUTs of archive media will stall a browser's connection pool
    // and make the meter lie about what is in flight.
    let cursor = 0;
    await Promise.all(
      Array.from({ length: UPLOAD_CONCURRENCY }, async () => {
        for (;;) {
          const index = cursor++;
          if (index >= batch.length) return;
          const entry = batch[index];
          if (!entry) return;
          const ticket = byRelativePath.get(entry.relativePath);
          if (!ticket) {
            failed.push(entry.relativePath);
            progress.failed([entry.relativePath]);
            progress.settled(1);
            continue;
          }
          try {
            await putSignedUpload({
              signedUrl: ticket.upload_url,
              body: entry.file,
              // The type the API resolved and validated, NOT `entry.file.type`.
              // The browser reports an empty type for several formats a
              // Discord archive is full of (.heic, .mkv, .avif); that becomes
              // application/octet-stream, which the bucket allowlist rejects,
              // and the file can then never be marked uploaded.
              contentType: ticket.content_type,
              upsert: true,
              // The uploads running side by side share the link.
              timeoutMs: signedUploadTimeoutMs(
                entry.file.size,
                UPLOAD_CONCURRENCY,
              ),
            });
            landed.push(ticket.storage_path);
          } catch {
            failed.push(entry.relativePath);
            progress.failed([entry.relativePath]);
          } finally {
            progress.settled(1);
          }
        }
      }),
    );
  }

  // Said BEFORE the confirm loop, because the confirm calls can themselves
  // fail — control then leaves for the caller's catch, and this would never be
  // shown. The step also keeps it in state, so it outlives the toast.
  progress.unattempted(pending.length - attempted);
  if (mintFailureReason) progress.tell(mintFailureReason, "failed");

  // Chunked, because the API caps this at 500 paths. An unbatched call on a
  // real archive is a 400 that leaves every file unconfirmed.
  for (let i = 0; i < landed.length; i += CONFIRM_BATCH) {
    await confirmUploads({
      id: importId,
      storage_paths: landed.slice(i, i + CONFIRM_BATCH),
    });
  }

  return {
    guildName,
    channels: [...channels.values()].sort((a, b) =>
      a.channelName.localeCompare(b.channelName),
    ),
    // Roles are discovered server-side while parsing, so the wizard offers the
    // mapping grid against what the export's authors actually carry. Until the
    // scan runs there is nothing to show, and an empty grid is honest.
    roles: [],
    exportCount: staged.filter((entry) => entry.kind === "export").length,
    mediaCount: staged.filter((entry) => entry.kind === "media").length,
    resumedCount: skipped,
    // Everything still missing: refused, plus never sent.
    pendingUploads: failed.length + (pending.length - attempted),
  };
}
