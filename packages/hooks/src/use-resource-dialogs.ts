import { useState } from "react";
import { MOVE_DOCUMENT_TITLE } from "./document-library";
import { errorCopy, failureLine } from "./error-copy";
import {
  matchingFolderChoices,
  moveChoiceNote,
  moveFolderChoices,
  placeNamer,
  type FolderChoice,
} from "./resource-folder-picker";
import {
  renamedFolderName,
  RESOURCES_WORDS,
  type ResourceDocumentRow,
  type ResourcesData,
  type ResourcesPlace,
} from "./resources-view";
import {
  actionFailure,
  useFieldFailure,
  type ActionFailure,
} from "./use-failure-line";
import type {
  useCreateDocumentFolder,
  useDeleteDocument,
  useDeleteDocumentFolder,
  useMoveDocuments,
  useUpdateDocument,
  useUpdateDocumentFolder,
} from "./use-documents";

/**
 * What Resources' dialogs do, worked out once for web and the phone: Rename,
 * Delete, New folder and Move. Each app draws its own dialog or sheet around
 * these and keeps only the drawing. Each app reads the writes from
 * `@repo/hooks` and hands them in, as `useFolderAccessForm` takes its save.
 */

/** What a dialog acts on: a file, or a folder's place. */
export type ResourceTarget =
  | { type: "file"; doc: ResourceDocumentRow }
  | { type: "folder"; place: ResourcesPlace };

/** Where a new folder goes: the top (`null`), or inside a place's folder. */
export type NewFolderTarget = { inside: ResourcesPlace | null };

/**
 * How each app shows a toast. `sayFailed` joins a title and the reason in
 * the app's own way (its `toastLine`).
 */
export type ResourceToasts = {
  say: (line: string) => void;
  sayFailed: (title: string, reason: string) => void;
};

/** The thing's name as the member sees it. */
function resourceTargetName(target: ResourceTarget): string {
  return target.type === "file" ? target.doc.title : target.place.label;
}

/** A key per thing, so each opening of a form starts from its own name. */
export function resourceTargetKey(target: ResourceTarget): string {
  return target.type === "file" ? target.doc.id : target.place.key;
}

/** Rename's title: a folder or a file. */
export function renameResourceTitle(target: ResourceTarget | null): string {
  return target?.type === "folder"
    ? RESOURCES_WORDS.renameFolder
    : RESOURCES_WORDS.renameFile;
}

/** Delete's title and line, naming the thing. */
export function deleteResourceWords(target: ResourceTarget | null): {
  title: string;
  line: string;
} {
  return {
    title: target
      ? target.type === "file"
        ? RESOURCES_WORDS.deleteFile(target.doc.title)
        : RESOURCES_WORDS.deleteFolder(target.place.label)
      : "",
    line:
      target?.type === "folder"
        ? RESOURCES_WORDS.deleteFolderLine
        : RESOURCES_WORDS.deleteFileLine,
  };
}

/** New folder's title: at the top, or inside the place it names. */
export function newFolderTitle(target: NewFolderTarget | null): string {
  return target?.inside
    ? RESOURCES_WORDS.newFolderIn(target.inside.label)
    : RESOURCES_WORDS.newFolder;
}

/**
 * Rename (R4Menus): one name, starting from the thing's own. A folder is
 * renamed by its own name; the path above it stays. An empty or unchanged
 * name just closes.
 */
export function useRenameResource({
  target,
  onClose,
  renameFile,
  renameFolder,
  toasts,
}: {
  target: ResourceTarget;
  onClose: () => void;
  /** `useUpdateDocument()`. */
  renameFile: ReturnType<typeof useUpdateDocument>;
  /** `useUpdateDocumentFolder()`. */
  renameFolder: ReturnType<typeof useUpdateDocumentFolder>;
  toasts: ResourceToasts;
}) {
  const [name, setName] = useState(resourceTargetName(target));
  const refused = useFieldFailure();
  const trimmed = name.trim();

  const save = () => {
    if (!trimmed || trimmed === resourceTargetName(target).trim()) {
      onClose();
      return;
    }
    refused.clear();
    const done = {
      onSuccess: () => {
        toasts.say(RESOURCES_WORDS.renamed);
        onClose();
      },
      onError: (failure: unknown) =>
        refused.say(
          failure,
          errorCopy(failure, RESOURCES_WORDS.cantRename),
          RESOURCES_WORDS.cantRename,
        ),
    };
    if (target.type === "file") {
      renameFile.mutate({ id: target.doc.id, title: trimmed }, done);
    } else if (target.place.folder) {
      renameFolder.mutate(
        {
          id: target.place.folder.id,
          name: renamedFolderName(target.place, trimmed),
        },
        done,
      );
    }
  };

  return {
    name,
    /** A new name clears the last refusal. */
    setName: (next: string) => {
      setName(next);
      refused.clear();
    },
    error: refused.error,
    failure: refused.failure,
    trimmed,
    pending: renameFile.isPending || renameFolder.isPending,
    save,
  };
}

/**
 * Delete, once asked (R4Menus: the red row, last, "confirmed by a dialog").
 * A file is gone for everyone; a folder's files move to the top
 * (`chapter-docs.md` § Folders).
 */
export function useDeleteResource({
  target,
  onClose,
  onDeletedPlace,
  onDeletedFile,
  deleteFile,
  deleteFolder,
  toasts,
}: {
  target: ResourceTarget | null;
  onClose: () => void;
  /** A folder went: the screen steps out of it if it stood there. */
  onDeletedPlace: (place: ResourcesPlace) => void;
  /** A file went: the viewer steps back to its folder if it had it open. */
  onDeletedFile?: (doc: ResourceDocumentRow) => void;
  /** `useDeleteDocument()`. */
  deleteFile: ReturnType<typeof useDeleteDocument>;
  /** `useDeleteDocumentFolder()`. */
  deleteFolder: ReturnType<typeof useDeleteDocumentFolder>;
  toasts: ResourceToasts;
}) {
  const confirm = () => {
    if (!target) return;
    const failed = (failure: unknown) =>
      toasts.sayFailed(RESOURCES_WORDS.cantDelete, errorCopy(failure));
    if (target.type === "file") {
      const doc = target.doc;
      deleteFile.mutate(doc.id, {
        onSuccess: () => {
          toasts.say(RESOURCES_WORDS.deleted);
          onClose();
          onDeletedFile?.(doc);
        },
        onError: failed,
      });
    } else if (target.place.folder) {
      const place = target.place;
      deleteFolder.mutate(target.place.folder.id, {
        onSuccess: () => {
          toasts.say(RESOURCES_WORDS.deleted);
          onClose();
          onDeletedPlace(place);
        },
        onError: failed,
      });
    }
  };

  return {
    pending: deleteFile.isPending || deleteFolder.isPending,
    confirm,
  };
}

/**
 * New folder (3C6, #7298): one name, at the top or inside a folder
 * (`inside_folder_id`), where it is named under it and starts with its
 * lists. Inside a folder from Google Drive the menu never offers it; the
 * API's 409 shows in its words if it comes.
 */
export function useNewFolder({
  target,
  onClose,
  onMade,
  create,
  toasts,
}: {
  target: NewFolderTarget;
  onClose: () => void;
  /**
   * The folder's full name, to open it, the folder as made, and whether to
   * open its Who can see and edit straight after (#7891): a top-level
   * folder starts closed (#7889), so its maker, when they manage it, picks
   * who it lets in now; one made inside another starts with its lists.
   */
  onMade?: (
    name: string,
    folder: NonNullable<ReturnType<typeof useCreateDocumentFolder>["data"]>,
    openAccess: boolean,
  ) => void;
  /** `useCreateDocumentFolder()`. */
  create: ReturnType<typeof useCreateDocumentFolder>;
  toasts: ResourceToasts;
}) {
  const [name, setName] = useState("");
  const refused = useFieldFailure();
  const trimmed = name.trim();

  const save = () => {
    if (!trimmed || create.isPending) return;
    refused.clear();
    const inside = target.inside?.folder ?? null;
    create.mutate(
      inside
        ? { name: trimmed, inside_folder_id: inside.id }
        : { name: trimmed },
      {
        onSuccess: (made) => {
          toasts.say(RESOURCES_WORDS.folderMade);
          onClose();
          onMade?.(
            made.name,
            made,
            !target.inside && made.my_level === "manage",
          );
        },
        onError: (failure: unknown) =>
          refused.say(
            failure,
            errorCopy(failure, RESOURCES_WORDS.cantMakeFolder, {
              serverWritesForMembers: true,
            }),
            RESOURCES_WORDS.cantMakeFolder,
          ),
      },
    );
  };

  return {
    name,
    /** A new name clears the last refusal. */
    setName: (next: string) => {
      setName(next);
      refused.clear();
    },
    error: refused.error,
    failure: refused.failure,
    trimmed,
    pending: create.isPending,
    save,
  };
}

/** Move's title: the one file's, or how many move. */
export function moveResourceTitle(
  files: readonly ResourceDocumentRow[],
): string {
  return files.length === 1
    ? MOVE_DOCUMENT_TITLE
    : RESOURCES_WORDS.moveMany(files.length);
}

/** A key per set of files, so each opening of Move starts afresh. */
export function moveFilesKey(files: readonly ResourceDocumentRow[]): string {
  return files.map((file) => file.id).join(",");
}

/**
 * Move (3C6, #7298): one file, or the files selected in a folder, into
 * another folder or the top. The places the member may put them, matched
 * against the search, each saying what moving there does to who sees them
 * (`moveChoiceNote`) before it is picked. Picking moves: there is no second
 * button. A copy from the connected Drive folder is never
 * offered a Move; if the API refuses one anyway, its words show.
 */
export function useMoveResource({
  files,
  data,
  onClose,
  onMoved,
  move,
  toasts,
}: {
  files: readonly ResourceDocumentRow[];
  data: ResourcesData;
  onClose: () => void;
  onMoved?: () => void;
  /** `useMoveDocuments()`. */
  move: ReturnType<typeof useMoveDocuments>;
  toasts: ResourceToasts;
}) {
  const [query, setQuery] = useState("");
  const [failure, setFailure] = useState<
    (ActionFailure & { choice: FolderChoice }) | null
  >(null);
  const folders = data.folderRows ?? [];
  const choices = moveFolderChoices(
    files,
    folders,
    data.viewer,
    RESOURCES_WORDS.top,
    data.index ? placeNamer(data.index) : undefined,
  );

  const pick = (choice: FolderChoice) => {
    if (move.isPending) return;
    setFailure(null);
    move.mutate(
      { document_ids: files.map((file) => file.id), folder: choice.name },
      {
        onSuccess: () => {
          toasts.say(RESOURCES_WORDS.moved(choice.label));
          onMoved?.();
          onClose();
        },
        onError: (error) =>
          setFailure({
            ...actionFailure(
              error,
              failureLine(error, RESOURCES_WORDS.cantMove, {
                serverWritesForMembers: true,
              }),
            ),
            choice,
          }),
      },
    );
  };

  return {
    query,
    setQuery,
    /** The last move that failed, for the error toast. */
    failure,
    /** Moves to the same place again. */
    retry: () => {
      if (failure) pick(failure.choice);
    },
    /** Nowhere to move them at all. */
    nowhere: choices.length === 0,
    /** The places matching the search. */
    shown: matchingFolderChoices(choices, query),
    /** A place's row line: its path, and what moving there does. */
    meta: (choice: FolderChoice): string | undefined =>
      [choice.path, moveChoiceNote(files, folders, choice.name)]
        .filter(Boolean)
        .join(" · ") || undefined,
    pick,
  };
}
