import { useState } from "react";
import {
  documentsFolderWebHref,
  documentWebHref,
  isDriveFolderCopy,
  minutesWebHref,
} from "@repo/validation";
import { errorCopy } from "./error-copy";
import { driveFolderUrl } from "./google-drive-line";
import {
  RESOURCE_MENU_GROUP,
  type ResourceMenuAction,
  type ResourceMenuRow,
} from "./resource-menu";
import {
  minutesOpening,
  type MinutesOpening,
  type useMinutesMeetings,
} from "./resources-minutes";
import {
  RESOURCES_WORDS,
  type ResourceDocumentRow,
  type ResourceFolderRow,
  type ResourcesData,
  type ResourcesPlace,
} from "./resources-view";
import type {
  DocumentStarIds,
  useSetDocumentPin,
  useSetDocumentStar,
} from "./use-documents";
import type {
  NewFolderTarget,
  ResourceTarget,
  ResourceToasts,
} from "./use-resource-dialogs";

/**
 * What Resources' one menu does, worked out once for web and the phone
 * (3C5, #7297; R4Menus, R4Phones2): which dialog is open, pinning, and each
 * row's job where both apps do the same thing. Each app hands in what only
 * it does (opening a file or a page, saving a file, its own addresses) and
 * draws the entries and dialogs.
 */

/** The dialog the menu has open, if any. */
export type ResourceMenuDialog =
  | { kind: "rename" | "delete"; target: ResourceTarget }
  | { kind: "details" | "send-in-chat"; doc: ResourceDocumentRow }
  | {
      kind: "move";
      files: readonly ResourceDocumentRow[];
      onMoved?: () => void;
    }
  | { kind: "new-folder"; target: NewFolderTarget }
  | { kind: "link-google" }
  | null;

/**
 * The shared rows as an app's entries, a line between groups. `entry` draws
 * one row in the app's kit.
 */
export function resourceMenuEntries<Entry>(
  rows: readonly ResourceMenuRow[],
  act: (action: ResourceMenuAction) => void,
  entry: (row: ResourceMenuRow, onSelect: () => void) => Entry,
): (Entry | "separator")[] {
  const entries: (Entry | "separator")[] = [];
  let group: number | null = null;
  for (const row of rows) {
    const at = RESOURCE_MENU_GROUP[row.action];
    if (group !== null && at !== group) entries.push("separator");
    group = at;
    entries.push(entry(row, () => act(row.action)));
  }
  return entries;
}

/**
 * Whether any minutes are in the library: the menu reads which meeting
 * each minutes row files only then.
 */
export function libraryHasMinutes(data: ResourcesData): boolean {
  return !!data.index?.documents.some((doc) => doc.meeting_id);
}

/** What only the app does for a file's row. */
export type FileMenuJobs = {
  open: (doc: ResourceDocumentRow) => void;
  /** Saves the file: web downloads it, the phone shares it. */
  download: (doc: ResourceDocumentRow) => void;
  newVersion: (doc: ResourceDocumentRow) => void;
  access: (doc: ResourceDocumentRow) => void;
};

/** What only the app does for a folder's row. */
export type FolderMenuJobs = {
  open: (place: ResourcesPlace) => void;
  uploadHere: (folder: ResourceFolderRow) => void;
  access: (folder: ResourceFolderRow) => void;
};

/**
 * Whether the member starred a file or a folder, for its menu's Star row:
 * `undefined` while their stars haven't loaded, so the row stays off
 * rather than guessing.
 */
export function starredOf(
  stars: DocumentStarIds | undefined,
  target: { kind: "folder" | "document"; id: string } | null,
): boolean | undefined {
  if (!stars || !target) return undefined;
  return (
    target.kind === "folder" ? stars.folder_ids : stars.document_ids
  ).includes(target.id);
}

export function useResourceMenuState({
  linkGoogle,
  minutes,
  setPin,
  setStar,
  openPage,
  copyLink,
  toasts,
}: {
  /** `ResourcesData.linkGoogle`. */
  linkGoogle: boolean;
  /** `useMinutesMeetings({ enabled: libraryHasMinutes(data) })`. */
  minutes: ReturnType<typeof useMinutesMeetings>;
  /** `useSetDocumentPin()`. */
  setPin: ReturnType<typeof useSetDocumentPin>;
  /** `useSetDocumentStar()`: the member's own mark, moved on the tap. */
  setStar: ReturnType<typeof useSetDocumentStar>;
  /** Opens a page outside Frapp (a Drive file or folder). */
  openPage: (url: string) => void;
  /** Copies an address in Frapp, whole, and says so. */
  copyLink: (path: string) => void;
  toasts: ResourceToasts;
}) {
  const [dialog, setDialog] = useState<ResourceMenuDialog>(null);

  /** Where a meeting's minutes open, once the minutes read has settled. */
  const minutesOf = (meetingId: string): MinutesOpening =>
    minutesOpening(meetingId, minutes.byId.get(meetingId));

  // Drive would only turn them away, so they are asked for the account first
  // (Paul, 2026-11-29). A file added by its link is shared by whoever owns it.
  const asksForGoogle = (doc: ResourceDocumentRow) =>
    linkGoogle && isDriveFolderCopy(doc);

  const openInDrive = (doc: ResourceDocumentRow) => {
    if (asksForGoogle(doc)) setDialog({ kind: "link-google" });
    else if (doc.drive_url) openPage(doc.drive_url);
  };

  const pin = (
    target: { kind: "folder" | "document"; id: string },
    pinned: boolean,
  ) =>
    setPin.mutate(
      { target, pinned },
      {
        onSuccess: () =>
          toasts.say(
            pinned ? RESOURCES_WORDS.pinnedDone : RESOURCES_WORDS.unpinned,
          ),
        onError: (error) =>
          toasts.sayFailed(RESOURCES_WORDS.cantPin, errorCopy(error)),
      },
    );

  // A star is the member's own and moves on the tap (`useSetDocumentStar`),
  // so only a failure is said.
  const star = (
    target: { kind: "folder" | "document"; id: string },
    starred: boolean,
  ) =>
    setStar.mutate(
      { target, starred },
      {
        onError: (error) =>
          toasts.sayFailed(RESOURCES_WORDS.cantStar, errorCopy(error)),
      },
    );

  const fileAction = (
    doc: ResourceDocumentRow,
    action: ResourceMenuAction,
    jobs: FileMenuJobs,
  ) => {
    switch (action) {
      case "open":
        jobs.open(doc);
        return;
      case "open-in-drive":
      case "rename-in-drive":
        openInDrive(doc);
        return;
      case "download":
        jobs.download(doc);
        return;
      case "copy-link":
        // Minutes by their own address, which names them whatever has
        // loaded and opens on either app.
        copyLink(
          doc.meeting_id
            ? minutesWebHref(doc.meeting_id)
            : documentWebHref(doc.id),
        );
        return;
      case "details":
      case "send-in-chat":
        setDialog({ kind: action, doc });
        return;
      case "pin":
      case "unpin":
        pin({ kind: "document", id: doc.id }, action === "pin");
        return;
      case "star":
      case "unstar":
        star({ kind: "document", id: doc.id }, action === "star");
        return;
      case "rename":
      case "delete":
        setDialog({ kind: action, target: { type: "file", doc } });
        return;
      case "access":
        jobs.access(doc);
        return;
      case "move":
        setDialog({ kind: "move", files: [doc] });
        return;
      case "new-version":
        jobs.newVersion(doc);
        return;
      default:
        return;
    }
  };

  const folderAction = (
    place: ResourcesPlace,
    action: ResourceMenuAction,
    jobs: FolderMenuJobs,
  ) => {
    const folder = place.folder;
    switch (action) {
      case "open":
        jobs.open(place);
        return;
      case "open-in-drive":
        if (!folder?.drive_folder_id) return;
        if (linkGoogle) setDialog({ kind: "link-google" });
        else openPage(driveFolderUrl(folder.drive_folder_id));
        return;
      case "copy-link":
        // By its full name, which today's page opens too: most of the
        // chapter is still on it. The new page reads either.
        copyLink(documentsFolderWebHref(folder?.name ?? place.key));
        return;
      case "pin":
      case "unpin":
        if (folder) pin({ kind: "folder", id: folder.id }, action === "pin");
        return;
      case "star":
      case "unstar":
        if (folder) star({ kind: "folder", id: folder.id }, action === "star");
        return;
      case "rename":
      case "delete":
        if (folder) {
          setDialog({ kind: action, target: { type: "folder", place } });
        }
        return;
      case "new-folder":
        setDialog({ kind: "new-folder", target: { inside: place } });
        return;
      case "upload-here":
        if (folder) jobs.uploadHere(folder);
        return;
      case "access":
        if (folder) jobs.access(folder);
        return;
      default:
        return;
    }
  };

  return {
    /** Each dialog's target while it is open, for the app's dialogs. */
    shown: {
      move: dialog?.kind === "move" ? dialog.files : [],
      onMoved: dialog?.kind === "move" ? dialog.onMoved : undefined,
      newFolder: dialog?.kind === "new-folder" ? dialog.target : null,
      rename: dialog?.kind === "rename" ? dialog.target : null,
      delete: dialog?.kind === "delete" ? dialog.target : null,
      details: dialog?.kind === "details" ? dialog.doc : null,
      /** Send in chat's picker is asking where this file goes (#8187). */
      sendInChat: dialog?.kind === "send-in-chat" ? dialog.doc : null,
      linkGoogle: dialog?.kind === "link-google",
    },
    close: () => setDialog(null),
    minutesOf,
    fileAction,
    folderAction,
    asksForGoogle,
    /** Opens a Drive file there, or asks for a Google account first. */
    openInDrive,
    /** Move several files at once: a folder's selection. */
    moveFiles: (files: readonly ResourceDocumentRow[], onMoved?: () => void) =>
      setDialog({ kind: "move", files, onMoved }),
    /** New folder at the top, or inside the place. */
    newFolder: (inside: ResourcesPlace | null) =>
      setDialog({ kind: "new-folder", target: { inside } }),
  };
}
