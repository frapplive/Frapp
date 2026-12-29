"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { StatusSymbolName } from "@repo/validation";
import { useCountsAsUnsaved } from "./unsaved-guard";

/**
 * Upload in Resources (cutover 3C6, #7298): a row per file, each saying how
 * far it got, as Delphi's and AirOps' uploads draw them (Mobbin refs on
 * #7298). The queue is the same on web and the phone; only how a file's
 * bytes go up differs, so each app hands in its own `send` (web's
 * `putDocumentFile`, the phone's `uploadDocumentPhoto`).
 *
 * Files go up one at a time, in the order they were added: the same
 * signed-link and confirm calls a single upload makes, so a refusal names
 * its own file in the API's words and the rest carry on.
 */

export type UploadRowState = "waiting" | "sending" | "filed" | "refused";

/** Each row's state as the kits' status symbol draws it. */
export const UPLOAD_ROW_STATUS: Record<UploadRowState, StatusSymbolName> = {
  waiting: "waiting",
  sending: "waiting",
  filed: "done",
  refused: "absent",
};

/** The top of Resources as a folder picker's value: no folder is named it. */
export const TOP_FOLDER_VALUE = "\u0000top";

export type UploadRow<F> = {
  key: string;
  name: string;
  file: F;
  state: UploadRowState;
  /** Why it wasn't filed, in the API's or the gate's words. */
  reason: string | null;
  /**
   * A refused row Try again sends again: one the send refused, not one the
   * app's own type or size check turned away, which would only fail again.
   */
  retryable: boolean;
};

/** A picked file, or one the app's own check refused before sending. */
export type PickedUpload<F> = {
  name: string;
  file: F;
  /** The type or size check's words: the row shows refused at once. */
  refusal?: string | null;
};

/**
 * Sends one file into `folder` (its full name, or null for the top), and
 * answers null when it was filed, or why it wasn't. A refusal may hand back
 * the file to send again in place of the one sent: the phone's, whose
 * bytes are already in the bucket when only the confirm failed, so Try
 * again confirms them rather than uploading a second copy.
 */
export type SendUpload<F> = (
  file: F,
  folder: string | null,
) => Promise<string | null | { reason: string; file: F }>;

export const UPLOAD_WORDS = {
  title: "Upload",
  uploadHere: (folder: string) => `Upload to ${folder}`,
  addFiles: "Add files",
  addPhotos: "Add photos",
  /** Web only (#7900): the phone has no folder picker. */
  importFolder: "Import a folder",
  folder: "Folder",
  files: "Files",
  noFiles: "No files yet",
  remove: (name: string) => `Remove ${name}`,
  tryAgain: "Try again",
  states: {
    waiting: "Waiting",
    sending: "Uploading",
    filed: "Uploaded",
    refused: "Not uploaded",
  } satisfies Record<UploadRowState, string>,
  /** The main button: it counts no file until one is added. */
  send: (count: number) =>
    count === 0
      ? "Upload"
      : count === 1
        ? "Upload 1 file"
        : `Upload ${count.toLocaleString("en-US")} files`,
  done: "Done",
  filedAll: (count: number) =>
    count === 1 ? "Uploaded 1 file" : `Uploaded ${count.toLocaleString("en-US")} files`,
  filedSome: (filed: number, refused: number) =>
    `Uploaded ${filed.toLocaleString("en-US")}, ${refused.toLocaleString("en-US")} not uploaded`,
  /** Google Drive file by link (`chapter-docs.md` § Google Drive file by link). */
  driveLink: "Google Drive file by its link",
  driveLinkPlaceholder: "Paste a Docs, Sheets, Slides or Drive link",
  driveLinkAdd: "Add",
  driveLinkAdded: (title: string) => `Added ${title}`,
  driveLinkShare: (email: string) =>
    `If not anyone with the link can open it, share it with ${email} first.`,
  cantAddLink: "Couldn't add that file",
  /** A new version of one file (#6055). */
  newVersionDone: "Uploaded the new version",
  cantNewVersion: "Couldn't upload the new version",
} as const;

let nextKey = 0;

/**
 * The queue: add picked files, take one off before it's sent, send them
 * all, and send again what was refused. `sending` is true while any file
 * is on its way.
 */
export function useResourceUploadQueue<F>(send: SendUpload<F>) {
  const [rows, setRows] = useState<UploadRow<F>[]>([]);
  const [sending, setSending] = useState(false);
  // Every file not up yet, and any that Try again may still send.
  useCountsAsUnsaved(
    rows.some((row) => (row.state === "refused" ? row.retryable : row.state !== "filed")),
  );
  // The rows as the loop last left them, read between awaits.
  const latest = useRef(rows);
  useEffect(() => {
    latest.current = rows;
  }, [rows]);

  const patch = (key: string, change: Partial<UploadRow<F>>) =>
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...change } : row)),
    );

  const add = useCallback((picked: readonly PickedUpload<F>[]) => {
    setRows((current) => [
      ...current,
      ...picked.map(
        (pick): UploadRow<F> => ({
          key: `upload-${++nextKey}`,
          name: pick.name,
          file: pick.file,
          state: pick.refusal ? "refused" : "waiting",
          reason: pick.refusal ?? null,
          retryable: false,
        }),
      ),
    ]);
  }, []);

  // Taken off while the queue runs: the loop skips it.
  const removed = useRef(new Set<string>());
  const remove = useCallback((key: string) => {
    removed.current.add(key);
    setRows((current) => current.filter((row) => row.key !== key || row.state === "sending"));
  }, []);

  // One run at a time, held in a ref so a second press in the same render
  // doesn't start a second loop.
  const running = useRef(false);

  /**
   * Sends every waiting file, in order; `retry` first marks the refused
   * rows Try again may send waiting. Answers the line to say once the run
   * is over ("Uploaded 3 files"), or null when nothing was filed in it.
   */
  const start = async (
    folder: string | null,
    options?: { retry?: boolean },
  ): Promise<string | null> => {
    if (running.current) return null;
    running.current = true;
    setSending(true);
    let filed = 0;
    let refused = 0;
    try {
      let rows = latest.current;
      if (options?.retry) {
        rows = rows.map((row) =>
          row.state === "refused" && row.retryable
            ? { ...row, state: "waiting" as const, reason: null }
            : row,
        );
        latest.current = rows;
        setRows(rows);
      }
      for (const row of rows) {
        if (row.state !== "waiting" || removed.current.has(row.key)) continue;
        patch(row.key, { state: "sending" });
        let answer: Awaited<ReturnType<SendUpload<F>>>;
        try {
          answer = await send(row.file, folder);
        } catch {
          answer = UPLOAD_WORDS.states.refused;
        }
        if (answer === null) {
          filed += 1;
          patch(row.key, { state: "filed", reason: null });
        } else {
          refused += 1;
          patch(
            row.key,
            typeof answer === "string"
              ? { state: "refused", reason: answer, retryable: true }
              : { state: "refused", reason: answer.reason, file: answer.file, retryable: true },
          );
        }
      }
    } finally {
      running.current = false;
      setSending(false);
    }
    if (filed === 0) return null;
    return refused > 0
      ? UPLOAD_WORDS.filedSome(filed, refused)
      : UPLOAD_WORDS.filedAll(filed);
  };

  return { rows, sending, add, remove, start, summary: uploadSummary(rows) };
}

/** How the queue stands, for its main button and the line once it's done. */
export function uploadSummary(rows: readonly UploadRow<unknown>[]) {
  const count = (state: UploadRowState) => rows.filter((row) => row.state === state).length;
  const waiting = count("waiting");
  const filed = count("filed");
  const refused = count("refused");
  const sending = count("sending");
  /** Every file has been tried and none is left to send. */
  const finished = rows.length > 0 && waiting === 0 && sending === 0;
  return {
    waiting,
    filed,
    refused,
    /** Refused rows Try again would send. */
    retryable: rows.filter((row) => row.state === "refused" && row.retryable).length,
    finished,
    /** The main button's words, and why it can't be pressed yet. */
    button: finished ? UPLOAD_WORDS.done : UPLOAD_WORDS.send(waiting + sending),
    unmet: rows.length === 0 ? UPLOAD_WORDS.noFiles : null,
  };
}
