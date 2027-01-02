"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { toastLine } from "@repo/validation";
import { MemberFacingError, errorCopy, failureLine } from "./error-copy";
import { useGateOpen } from "./kept-gate";
import { useKeptMemory, useKeptView } from "./kept-view";
import { placeNamer, uploadFolderChoices } from "./resource-folder-picker";
import {
  UPLOAD_WORDS,
  useResourceUploadQueue,
  useUploadsOfGoneFolders,
  type SendUpload,
  type UploadRow,
} from "./resource-upload";
import { RESOURCES_WORDS, type ResourcesData } from "./resources-view";
import { useFolderNameNow } from "./use-documents";
import {
  actionFailure,
  useFieldFailure,
  useSaveFailure,
  type SaysToasts,
} from "./use-failure-line";
import type { useAddGoogleDriveLink } from "./use-google-drive-links";

/**
 * What Upload does above its drawing (3C6, #7298), worked out once for web's
 * pane and the phone's pushed screen. The files and how far each got are
 * `resource-upload.ts`'s.
 */

/**
 * Files that didn't go up. Taken down as they are sent again, and as the
 * folder or the type changes: its Try again sends them as they were set when
 * they failed, and the form's own as they are set.
 */
const NOT_UPLOADED = "resource-upload: not uploaded";

type ClearFailure = (track: string) => void;

/** What is set for the files, and a Drive link not added yet. */
type UploadSettings = {
  /** The folder picked here, by its id; unset for the one it was opened for. */
  folder?: string | null;
  documentType: string | null;
  link: string;
  /** What is here was for a folder that has gone. */
  gone?: boolean;
};

const NOTHING_SET: UploadSettings = { documentType: null, link: "" };

/** Kept for the folder Upload was opened for, `""` for the top. */
const keptAs = (folderId: string) => `upload:${folderId}`;

/**
 * Where Upload opens with no folder asked for: the top, or the first folder
 * of someone who may only add to some. Undefined for who may add nowhere.
 */
export const uploadHome = (data: ResourcesData) =>
  uploadFolderChoices(
    data.folderRows ?? [],
    data.viewer,
    RESOURCES_WORDS.top,
  )[0];

/**
 * Brings what Upload holds for a folder that has gone to where it opens
 * without one, which then says so. Resources' page does it as it lists the
 * folders, and Upload itself, which can be opened from any page.
 */
export function useBringUploadsHome(
  data: ResourcesData,
  clearFailure: ClearFailure,
): void {
  const memory = useKeptMemory();
  const checked = useGateOpen();
  const home = uploadHome(data);
  useUploadsOfGoneFolders(
    checked && data.folderRows ? data.folderRows.map(({ id }) => id) : null,
    home && (home.id ?? ""),
    (id, files) => {
      const from = memory.read<UploadSettings | null>(keptAs(id));
      memory.write(keptAs(id), null);
      if (!home || (!files && !from?.link)) return;
      const at = keptAs(home.id ?? "");
      const to = memory.read<UploadSettings | null>(at);
      // Files someone had already sent elsewhere by hand still go there.
      const elsewhere =
        to?.folder === undefined &&
        (data.folderRows ?? []).some((row) => row.id === from?.folder);
      memory.write(at, {
        folder: elsewhere ? from?.folder : to?.folder,
        documentType: to?.documentType ?? from?.documentType ?? null,
        link: to?.link || from?.link || "",
        gone: !elsewhere,
      } satisfies UploadSettings);
      if (files) clearFailure(NOT_UPLOADED);
    },
  );
}

/**
 * Upload open on a folder that has gone moves on to where it opens without
 * one: `move` gets that folder's id, null for the top. `gone` waits for what
 * is still being sent there.
 */
function useLeaveGoneFolder(
  data: ResourcesData,
  gone: boolean,
  move: (folderId: string | null) => void,
): void {
  const memory = useKeptMemory();
  const leave = useEffectEvent(() => {
    const home = uploadHome(data);
    if (!home) return;
    const at = keptAs(home.id ?? "");
    const set = memory.read<UploadSettings | null>(at) ?? NOTHING_SET;
    if (set.folder === undefined) memory.write(at, { ...set, gone: true });
    move(home.id);
  });
  useEffect(() => {
    if (gone) leave();
  }, [gone]);
}

/**
 * Upload, opened for a folder (`opened`, its id; null for the top): what was
 * picked and how far it got, where the files go and what they are filed
 * under. All of it is kept while the app is open, per folder it was opened
 * for, so a member who leaves comes back to it.
 *
 * Folders are held by their ids, since one can be renamed or deleted
 * meanwhile: a renamed one is still where the files go, and for one that has
 * gone it says where they go instead.
 */
export function useResourceUploadForm<F>({
  data,
  opened,
  onGone,
  onDone,
  send: sendFile,
  tell,
  errorToast,
  clearFailure,
}: {
  data: ResourcesData;
  opened: string | null;
  /** That folder has gone: on to where it opens without one. */
  onGone: (home: string | null) => void;
  /** Done, pressed once every file has been tried. */
  onDone: () => void;
  /**
   * Sends one file. `folderNow` is what the folder is called as it is asked
   * (`useFolderNameNow`), and undefined once it has gone.
   */
  send: (
    file: F,
    into: {
      folderNow: () => Promise<string | null | undefined>;
      documentType: string | null;
    },
  ) => ReturnType<SendUpload<F>>;
  /** What came of a run, said wherever the member is by then. */
  tell: (line: string) => void;
  errorToast: SaysToasts["errorToast"];
  clearFailure: ClearFailure;
}) {
  const choices = uploadFolderChoices(
    data.folderRows ?? [],
    data.viewer,
    RESOURCES_WORDS.top,
    data.index ? placeNamer(data.index) : undefined,
  );
  const offered = (id: string | null) =>
    choices.find((choice) => choice.id === id);
  const gone = (id: string | null) =>
    id !== null && !data.folderRows?.some((row) => row.id === id);
  const [kept, setKept] = useKeptView<UploadSettings | null>(
    keptAs(opened ?? ""),
    null,
  );
  const settings = kept ?? NOTHING_SET;
  const { documentType, link } = settings;
  const wanted = settings.folder === undefined ? opened : settings.folder;
  const into = offered(wanted) ?? offered(opened) ?? choices[0];
  const folder = into?.id ?? null;
  const set = (change: Partial<UploadSettings>) =>
    setKept((now) => ({ ...(now ?? NOTHING_SET), ...change }));
  const folderNameNow = useFolderNameNow();
  const queue = useResourceUploadQueue<F>(
    (file, folderId) =>
      sendFile(file, {
        folderNow: () => folderNameNow(folderId),
        documentType,
      }),
    opened ?? "",
  );
  useLeaveGoneFolder(data, gone(opened) && !queue.sending, onGone);
  const unsent = !queue.sending && (queue.unsent || link.trim() !== "");
  const [restored, setRestored] = useState(unsent);
  const drop = () => {
    setRestored(false);
    clearFailure(NOT_UPLOADED);
    queue.clear();
    setKept(null);
  };
  // Left with nothing in it, by its X or by something in its place, it opens
  // next time with no word of a folder that had gone.
  const onLeft = useEffectEvent(() => {
    if (settings.gone && !unsent && !queue.sending) setKept(null);
  });
  useEffect(() => () => onLeft(), []);

  // What came of a run is said as it ends, as the member may have left Upload
  // by then.
  const run = async (retry: boolean) => {
    setRestored(false);
    clearFailure(NOT_UPLOADED);
    const ran = await queue.start(folder, { retry });
    if (ran?.failed) {
      // Trying again can't bring the folder back: what is left of them waits
      // in Upload, where it says they go instead.
      const left = (await folderNameNow(folder)) === undefined;
      errorToast({
        line: left ? toastLine(ran.line, UPLOAD_WORDS.folderGone) : ran.line,
        track: NOT_UPLOADED,
        retry: left ? undefined : () => void run(true),
      });
    } else if (ran) {
      tell(ran.line);
    }
  };

  return {
    choices,
    /** Where the files go, by its id; null for the top. */
    folder,
    into,
    setFolder: (id: string | null) => {
      clearFailure(NOT_UPLOADED);
      set({ folder: id, gone: false });
    },
    /** What was picked here was for a folder that has gone. */
    folderGone: settings.gone || gone(wanted),
    documentType,
    setDocumentType: (type: string | null) => {
      clearFailure(NOT_UPLOADED);
      set({ documentType: type });
    },
    /** A Drive link not added yet. */
    link,
    setLink: (next: string) => set({ link: next }),
    rows: queue.rows,
    sending: queue.sending,
    summary: queue.summary,
    add: queue.add,
    remove: (row: UploadRow<F>) => {
      // With the last one that could be tried again goes the offer.
      if (row.retryable && queue.summary.retryable === 1) {
        clearFailure(NOT_UPLOADED);
      }
      queue.remove(row.key);
    },
    /** Something would be lost if it were let go of now. */
    unsent,
    /** It opened on what was left unsent. */
    restored: restored && unsent,
    /** Lets go of all of it. */
    drop,
    /** The main button: sends them, and is Done once each has been tried. */
    submit: () => {
      if (queue.summary.finished) {
        drop();
        onDone();
      } else void run(false);
    },
    tryAgain: () => void run(true),
  };
}

/** A link that wasn't added, said wherever the member is by then. */
const LINK_NOT_ADDED = "resource-upload: drive link not added";

/**
 * A Google Drive file by its link (`chapter-docs.md` § Google Drive file by
 * link): Frapp copies it in now and keeps it matching Drive.
 */
export function useDriveLinkForm({
  folder,
  link,
  onLink,
  addLink,
  tell,
}: {
  /** By its id; null for the top. */
  folder: string | null;
  link: string;
  onLink: (link: string) => void;
  /** `useAddGoogleDriveLink()`. */
  addLink: Pick<ReturnType<typeof useAddGoogleDriveLink>, "mutateAsync">;
  tell: (line: string) => void;
}) {
  const folderNameNow = useFolderNameNow();
  const problem = useFieldFailure();
  const late = useSaveFailure(LINK_NOT_ADDED, folder ?? "");
  const [adding, setAdding] = useState(false);

  // Awaited, not told by callbacks: those go with the form, and a link that
  // was added would be offered again.
  const add = async () => {
    const trimmed = link.trim();
    if (!trimmed || adding) return;
    setAdding(true);
    problem.clear();
    late.clear();
    try {
      const name = await folderNameNow(folder);
      if (name === undefined) {
        throw new MemberFacingError(UPLOAD_WORDS.folderGone);
      }
      const doc = await addLink.mutateAsync({ link: trimmed, folder: name });
      onLink("");
      tell(UPLOAD_WORDS.driveLinkAdded(doc.title));
    } catch (error) {
      const words = { serverWritesForMembers: true };
      const what = UPLOAD_WORDS.cantAddLink;
      if (late.here.current) {
        problem.say(error, errorCopy(error, what, words), what);
      } else {
        late.say(
          actionFailure(error, failureLine(error, what, words)),
          () => void add(),
        );
      }
    } finally {
      setAdding(false);
    }
  };

  return {
    /** Typed into: what was wrong with it no longer stands. */
    type: (next: string) => {
      onLink(next);
      problem.clear();
    },
    error: problem.error,
    /** For the app's `useFailureToast`, under `track`. */
    failure: problem.failure,
    track: LINK_NOT_ADDED,
    adding,
    add: () => void add(),
  };
}
