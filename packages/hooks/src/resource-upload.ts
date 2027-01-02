"use client";

import { useState, useSyncExternalStore } from "react";
import type { StatusSymbolName } from "@repo/validation";
import { keptKey } from "./kept-drafts";
import { keptPickedFiles, useDropGonePicks } from "./picked-files";
import { useCountsAsUnsaved } from "./unsaved-guard";
import { useClientScopeIfAny } from "./use-frapp-client";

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
  /** Why a file wasn't sent: what it was picked for was deleted. */
  folderGone: "That folder is gone",
  /** Over the folder it goes to instead, `null` for the top. */
  folderGoneTo: (to: string | null) =>
    `That folder is gone, so files go to ${to ?? "the top of Resources"}.`,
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
    count === 1
      ? "Uploaded 1 file"
      : `Uploaded ${count.toLocaleString("en-US")} files`,
  filedSome: (filed: number, refused: number) =>
    `Uploaded ${filed.toLocaleString("en-US")}, ${refused.toLocaleString("en-US")} not uploaded`,
  filedNone: (refused: number) =>
    refused === 1
      ? "1 file not uploaded"
      : `${refused.toLocaleString("en-US")} files not uploaded`,
  /** Google Drive file by link (`chapter-docs.md` § Google Drive file by link). */
  driveLink: "Google Drive file by its link",
  driveLinkPlaceholder: "Paste a Docs, Sheets, Slides or Drive link",
  driveLinkUnmet: "Paste a Drive link",
  driveLinkAdd: "Add",
  driveLinkAdded: (title: string) => `Added ${title}`,
  driveLinkShare: (email: string) =>
    `If not anyone with the link can open it, share it with ${email} first.`,
  cantAddLink: "Couldn't add that file",
  /** A new version of one file (#6055). */
  newVersionDone: "Uploaded the new version",
  cantNewVersion: "Couldn't upload the new version",
} as const;

/** A file not up yet, or one that Try again may still send. */
const isUnsent = (row: UploadRow<unknown>) =>
  row.state === "refused" ? row.retryable : row.state !== "filed";

/** What to say of a run once it is over, wherever the member is by then. */
export type UploadRun = {
  line: string;
  /** Some of it isn't up, and Try again sends that again. */
  failed: boolean;
};

type QueueState<F> = { rows: readonly UploadRow<F>[]; sending: boolean };

type UploadQueue<F> = {
  now: () => QueueState<F>;
  follow: (listener: () => void) => () => void;
  add: (picked: readonly PickedUpload<F>[]) => void;
  /** Takes a file off, unless it is on its way. */
  remove: (key: string) => void;
  /** Takes every file off: what is still waiting is never sent. */
  clear: () => void;
  start: (
    send: SendUpload<F>,
    folder: string | null,
    options?: { retry?: boolean },
  ) => Promise<UploadRun | null>;
  files: () => number;
  unsaved: () => boolean;
};

let nextKey = 0;

/** A queue that goes on sending when the screen that started it is gone. */
function makeUploadQueue<F>(): UploadQueue<F> {
  let state: QueueState<F> = { rows: [], sending: false };
  const listeners = new Set<() => void>();
  const set = (change: Partial<QueueState<F>>) => {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener());
  };
  const patch = (key: string, change: Partial<UploadRow<F>>) =>
    set({
      rows: state.rows.map((row) =>
        row.key === key ? { ...row, ...change } : row,
      ),
    });

  const start: UploadQueue<F>["start"] = async (send, folder, options) => {
    if (state.sending) return null;
    set({
      sending: true,
      rows: options?.retry
        ? state.rows.map((row) =>
            row.state === "refused" && row.retryable
              ? { ...row, state: "waiting", reason: null }
              : row,
          )
        : state.rows,
    });
    let filed = 0;
    let refused = 0;
    try {
      // A file added from here on waits for the next press. One taken off
      // meanwhile is no longer among the rows when its turn comes.
      const turns = state.rows
        .filter((row) => row.state === "waiting")
        .map((row) => row.key);
      for (const key of turns) {
        const row = state.rows.find((each) => each.key === key);
        if (!row) continue;
        patch(key, { state: "sending" });
        let answer: Awaited<ReturnType<SendUpload<F>>>;
        try {
          answer = await send(row.file, folder);
        } catch {
          answer = UPLOAD_WORDS.states.refused;
        }
        // Everything was let go of meanwhile: nobody is told of this one.
        if (!state.rows.some((each) => each.key === key)) continue;
        if (answer === null) {
          filed += 1;
          patch(key, { state: "filed", reason: null });
        } else {
          refused += 1;
          patch(
            key,
            typeof answer === "string"
              ? { state: "refused", reason: answer, retryable: true }
              : {
                  state: "refused",
                  reason: answer.reason,
                  file: answer.file,
                  retryable: true,
                },
          );
        }
      }
    } finally {
      set({ sending: false });
    }
    if (refused === 0) {
      return filed === 0
        ? null
        : { line: UPLOAD_WORDS.filedAll(filed), failed: false };
    }
    return {
      line:
        filed === 0
          ? UPLOAD_WORDS.filedNone(refused)
          : UPLOAD_WORDS.filedSome(filed, refused),
      failed: true,
    };
  };
  const files = () => state.rows.filter(isUnsent).length;

  return {
    now: () => state,
    follow: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    add: (picked) =>
      set({
        rows: [
          ...state.rows,
          ...picked.map((pick): UploadRow<F> => ({
            key: `upload-${++nextKey}`,
            name: pick.name,
            file: pick.file,
            state: pick.refusal ? "refused" : "waiting",
            reason: pick.refusal ?? null,
            retryable: false,
          })),
        ],
      }),
    remove: (key) =>
      set({
        rows: state.rows.filter(
          (row) => row.key !== key || row.state === "sending",
        ),
      }),
    clear: () => set({ rows: [] }),
    start,
    files,
    unsaved: () => files() > 0,
  };
}

/** The queues of an app that keeps them, each for the place it was opened for. */
const keptQueues = keptPickedFiles(makeUploadQueue<unknown>);

function keptQueue<F>(key: string): UploadQueue<F> {
  // A key is one form's, which only ever puts its own kind of file in.
  return keptQueues.of(key) as unknown as UploadQueue<F>;
}

/**
 * Brings what was picked for a folder that has gone to `home`, the place
 * Upload opens on without it (`""` is the top), to wait there for the next
 * press. With no `home` the member may add a file nowhere, and it goes.
 *
 * `there` is every folder's id, null until they are read. `onMoved` is told
 * which folder it was, and whether any of its files came.
 */
export function useUploadsOfGoneFolders(
  there: readonly string[] | null,
  home: string | undefined,
  onMoved: (id: string, files: boolean) => void,
): void {
  const { userId, chapterId } = useClientScopeIfAny();
  useDropGonePicks(keptQueues, "upload", there, {
    waits: (queue) => queue.now().sending,
    takeOver: (queue, id) => {
      if (home === undefined) return;
      const unsent = queue.now().rows.filter(isUnsent);
      if (unsent.length > 0) {
        keptQueues
          .of(keptKey(userId, chapterId, `upload:${home}`))
          .add(unsent.map(({ name, file }) => ({ name, file })));
      }
      onMoved(id, unsent.length > 0);
    },
  });
}

/**
 * The queue: add picked files, take one off before it's sent, send them
 * all, and send again what was refused. `sending` is true while any file
 * is on its way.
 *
 * `start` sends every waiting file, in order; `retry` first marks the refused
 * rows Try again may send waiting. It answers what to say once the run
 * is over ("Uploaded 3 files"), or null when there was nothing to send. The
 * form may have gone by then, so it is said in a toast.
 *
 * `keep` is the id of the folder the files are picked for (`""` is the top),
 * and keeps the queue when the form goes: web's, whose pane something else
 * can take. Left out, the queue goes with its screen.
 */
export function useResourceUploadQueue<F>(send: SendUpload<F>, keep?: string) {
  const { userId, chapterId } = useClientScopeIfAny();
  const [own] = useState(makeUploadQueue<F>);
  const queue =
    keep === undefined
      ? own
      : keptQueue<F>(keptKey(userId, chapterId, `upload:${keep}`));
  const { rows, sending } = useSyncExternalStore(
    queue.follow,
    queue.now,
    queue.now,
  );
  const unsent = rows.some(isUnsent);
  useCountsAsUnsaved(unsent);
  return {
    rows,
    sending,
    /** Files that would be lost if the queue were cleared now. */
    unsent,
    add: queue.add,
    remove: queue.remove,
    clear: queue.clear,
    start: (folder: string | null, options?: { retry?: boolean }) =>
      queue.start(send, folder, options),
    summary: uploadSummary(rows),
  };
}

/** How the queue stands, for its main button and the line once it's done. */
export function uploadSummary(rows: readonly UploadRow<unknown>[]) {
  const count = (state: UploadRowState) =>
    rows.filter((row) => row.state === state).length;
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
    retryable: rows.filter((row) => row.state === "refused" && row.retryable)
      .length,
    finished,
    /** The main button's words, and why it can't be pressed yet. */
    button: finished ? UPLOAD_WORDS.done : UPLOAD_WORDS.send(waiting + sending),
    unmet: rows.length === 0 ? UPLOAD_WORDS.noFiles : null,
  };
}
