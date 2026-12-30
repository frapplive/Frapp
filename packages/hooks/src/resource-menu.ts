import {
  RENAME_IN_DRIVE_LABEL,
  canSetDocumentAccess,
  driveLink,
  isDriveFolderCopy,
  isMinutesDocument,
  mayMoveDocument,
  mayRenameDocument,
  mayUploadNewVersion,
} from "./document-library";

/**
 * The one menu on a file or a folder in Resources (cutover 3C, #6453; board
 * R4Menus, with R4Levels for who may do what): web's right click and More
 * button open it, and so does a long press on the phone (Paul's picks,
 * 2026-11-28). "Only what they may do is listed. Nothing is greyed out."
 * Since #7900 (Paul, 2026-12-14) the phone's rows show their More button
 * too (`Row`'s `more`), reversing the 11-28 pick of a long press alone.
 *
 * One rule decides the rows, in the board's order, from three things: what
 * the item is, where it came from (Google Drive owns the name and place of
 * what it synced), and the member's level in its folder
 * (`chapter-docs.md` § Folder levels). The API decides again on every
 * action; this only keeps a row off the menu that it would refuse.
 *
 * Not on a folder's menu, though R4Menus draws it on one made in Frapp:
 * Move. Folders don't nest on the server and no route moves one
 * (§ Folder levels, "Not built here"; #7308).
 */

export type ResourceMenuAction =
  | "open"
  | "open-in-drive"
  | "download"
  | "copy-link"
  | "send-in-chat"
  | "details"
  | "new-version"
  | "new-folder"
  | "upload-here"
  | "rename"
  | "rename-in-drive"
  | "move"
  | "star"
  | "unstar"
  | "pin"
  | "unpin"
  | "access"
  | "delete";

export type ResourceMenuRow = {
  action: ResourceMenuAction;
  label: string;
  /** Delete: drawn as the menu's dangerous row, and asks first. */
  destructive?: true;
};

/** A member's level in a folder, as `my_level` says it. */
export type FolderLevel = "view" | "edit" | "manage";

/** What the member holds chapter-wide, from their permissions. */
export type ResourceViewer = {
  userId: string | null;
  /** `chapter_docs:manage` (the President's `*` included). */
  manages: boolean;
  /** `chapter_docs:upload`. */
  uploads: boolean;
  /**
   * The chapter is chat only (#8877): files open and download, and nothing
   * is added, changed or deleted.
   */
  readOnly?: boolean;
  /**
   * The rows are the names a device kept (`kept-lists.ts`): a menu offers
   * only what takes no more than which file or folder it is.
   */
  still?: boolean;
};

/** Upload shows for whoever may upload documents or manages them. */
export function mayUploadDocuments(viewer: ResourceViewer): boolean {
  return !viewer.readOnly && (viewer.uploads || viewer.manages);
}

/** The fields of a `GET /v1/documents` row the menu reads. */
export type ResourceMenuDocument = {
  uploaded_by?: string | null;
  folder?: string | null;
  pinned_at?: string | null;
  meeting_id?: string | null;
  drive_file_id?: string | null;
  drive_link_status?: string | null;
  drive_url?: string | null;
};

/** The fields of a `GET /v1/documents/folders` row the menu reads. */
export type ResourceMenuFolder = {
  name: string;
  pinned_at?: string | null;
  drive_folder_id?: string | null;
  my_level: FolderLevel;
  my_can_add: boolean;
};

/**
 * Each row's words. The file viewer's own row (3C7, #7299) reads Open in
 * Google Drive and Download from here, so its buttons and its menu say the
 * same.
 */
export const RESOURCE_MENU_LABELS: Record<ResourceMenuAction, string> = {
  open: "Open",
  "open-in-drive": "Open in Google Drive",
  download: "Download",
  "copy-link": "Copy link",
  "send-in-chat": "Send in chat",
  details: "Details",
  "new-version": "Upload a new version",
  "new-folder": "New folder",
  "upload-here": "Upload here",
  rename: "Rename",
  "rename-in-drive": RENAME_IN_DRIVE_LABEL,
  move: "Move",
  star: "Star",
  unstar: "Unstar",
  pin: "Pin for the chapter",
  unpin: "Unpin for the chapter",
  // On a file. A folder's says "Who can see and edit" (below).
  access: "Who can see",
  delete: "Delete",
};

/**
 * Each row's symbol, by its name in `@repo/theme/symbols`: one icon for an
 * action on both apps (#8631). The phone names its own for `open` and
 * `download`, which do something else there.
 */
export const RESOURCE_MENU_SYMBOLS = {
  open: "expandPane",
  "open-in-drive": "drive",
  download: "download",
  "copy-link": "link",
  "send-in-chat": "message",
  details: "details",
  "new-version": "upload",
  "new-folder": "newFolder",
  "upload-here": "upload",
  rename: "edit",
  "rename-in-drive": "edit",
  move: "moveToFolder",
  star: "star",
  unstar: "unstar",
  pin: "pin",
  unpin: "unpin",
  access: "people",
  delete: "delete",
} as const satisfies Record<ResourceMenuAction, string>;

/**
 * On the phone a tap already opens a file, so its menu leads with what else
 * there is, and Download hands the file to the share sheet, which saves it
 * or sends it on (R4Phones2).
 */
export const PHONE_DOWNLOAD_LABEL = "Save or share";

/**
 * The menu's groups, ruled apart by a line as R4Menus draws them: reading
 * the thing, changing it, who sees it, and Delete last. Both apps draw the
 * rows `fileMenu` and `folderMenu` give in these groups.
 */
export const RESOURCE_MENU_GROUP: Record<ResourceMenuAction, number> = {
  open: 0,
  "open-in-drive": 0,
  download: 0,
  "copy-link": 0,
  "send-in-chat": 0,
  details: 0,
  "new-version": 1,
  "new-folder": 1,
  "upload-here": 1,
  rename: 1,
  "rename-in-drive": 1,
  move: 1,
  star: 2,
  unstar: 2,
  pin: 2,
  unpin: 2,
  access: 2,
  delete: 3,
};

/** A folder's lists set more than who sees it (R4Menus, R4Access). */
const FOLDER_ACCESS_LABEL = "Who can see and edit";

function row(
  action: ResourceMenuAction,
  label = RESOURCE_MENU_LABELS[action],
): ResourceMenuRow {
  return action === "delete"
    ? { action, label, destructive: true }
    : { action, label };
}

/**
 * A member's level on a file: its folder's (§ Folder levels, "A file's
 * level is its folder's"). The top level has no folder to hold a level in,
 * so a file there is managed by `chapter_docs:manage` alone, and so is one
 * whose folder this member can't see (their own upload, left in a folder
 * whose list later dropped them): `folder` is null for both.
 */
export function fileLevel(
  folder: Pick<ResourceMenuFolder, "my_level"> | null | undefined,
  viewer: Pick<ResourceViewer, "manages">,
): FolderLevel {
  if (viewer.manages) return "manage";
  return folder?.my_level ?? "view";
}

/**
 * A file's menu. `folder` is the row of the folder the file is in, null at
 * the top level or when the member can't see it; `folders` is every folder
 * the member has, null until they load (no Move until then,
 * `mayMoveDocument`).
 *
 * Minutes are no file: they open as minutes and are changed, shared and
 * deleted from there, so their row offers Open and Copy link, and, to
 * whoever may, Move (the API refiles a minutes row like any other) and the
 * pin.
 *
 * `platform: "phone"` is R4Phones2's sheet: no Open, since a tap opens the
 * file, and Download is "Save or share". Every other row is the same.
 *
 * `starred` is whether the member starred it for themselves (their own
 * mark, `GET /v1/documents/stars`): Star or Unstar, for anyone who sees it,
 * as today's Documents has it (#7900). Left out while the stars load, the
 * row is left off rather than guessed.
 *
 * A file from Google Drive takes its name from Drive, so where its menu
 * would offer Rename it offers Rename in Google Drive instead, which opens
 * it there, to anyone who sees it, as today's Documents does (#5563).
 */
export function fileMenu(
  doc: ResourceMenuDocument,
  {
    folder,
    folders,
    viewer,
    platform = "web",
    starred,
  }: {
    folder: ResourceMenuFolder | null;
    folders: readonly { name: string; my_can_add?: boolean }[] | null;
    viewer: ResourceViewer;
    platform?: "web" | "phone";
    starred?: boolean;
  },
): ResourceMenuRow[] {
  const level = fileLevel(folder, viewer);
  // Can edit covers anyone's file in the folder, as `chapter_docs:manage`
  // did chapter-wide: the shared rules take either as `manages`.
  const edits = level !== "view";
  const minutes = isMinutesDocument({ meeting_id: doc.meeting_id });
  const phone = platform === "phone";
  const rows: ResourceMenuRow[] = phone ? [] : [row("open")];
  if (viewer.still) {
    if (!minutes)
      rows.push(
        phone ? row("download", PHONE_DOWNLOAD_LABEL) : row("download"),
      );
    rows.push(row("copy-link"));
    return rows;
  }

  if (!minutes) {
    if (driveLink(doc)) rows.push(row("open-in-drive"));
    rows.push(phone ? row("download", PHONE_DOWNLOAD_LABEL) : row("download"));
  }
  rows.push(row("copy-link"));
  // A document card, beside Copy link (#8187); minutes are sent from their
  // own page, as minutes.
  if (!minutes) rows.push(row("send-in-chat"));
  if (!minutes) rows.push(row("details"));
  // Delete takes Can edit and is never the uploader's own; a copy from the
  // connected Drive folder is deleted in Drive. A file added by its Drive
  // link is deleted here, which unlinks it (§ Google Drive file by link).
  const deletes = edits && !minutes && !isDriveFolderCopy(doc);
  if (viewer.readOnly) return rows;

  if (
    mayUploadNewVersion(doc, viewer.userId, {
      uploads: viewer.uploads,
      manages: edits,
    })
  ) {
    rows.push(row("new-version"));
  }
  if (mayRenameDocument(doc, viewer.userId, { manages: edits })) {
    rows.push(row("rename"));
  } else if (!minutes && driveLink(doc)) {
    rows.push(row("rename-in-drive"));
  }
  // Someone moving a file only by their level in its folder also needs to
  // be able to add a file where it lands (`checkedMove` in the API): the
  // top level and a new folder take Upload documents, another folder takes
  // Can edit there. Its uploader and `chapter_docs:manage` need neither.
  const own = !!viewer.userId && doc.uploaded_by === viewer.userId;
  const somewhereToPut =
    viewer.manages ||
    own ||
    viewer.uploads ||
    (folders ?? []).some(
      (other) => other.name !== doc.folder && other.my_can_add === true,
    );
  if (
    somewhereToPut &&
    mayMoveDocument(doc, viewer.userId, { manages: edits, folders })
  ) {
    rows.push(row("move"));
  }
  if (starred !== undefined) rows.push(row(starred ? "unstar" : "star"));
  if (level === "manage") rows.push(row(doc.pinned_at ? "unpin" : "pin"));
  if (
    canSetDocumentAccess(doc, viewer.userId, {
      manages: level === "manage",
      uploads: viewer.uploads,
    })
  ) {
    rows.push(row("access"));
  }
  if (deletes) rows.push(row("delete"));
  return rows;
}

/**
 * A folder's menu. `folder` is null for the "…" row
 * (`@repo/hooks/resources-browse`), which is no folder and only opens.
 *
 * A folder from Google Drive keeps Drive's name and place and takes no
 * folder made inside it (the API answers 409 to each), so it offers no
 * Rename, Delete or New folder at any level.
 *
 * `starred` is as on a file's menu: Star or Unstar for anyone who sees the
 * folder, left off while the stars load. `readOnly` and `still` are the
 * viewer's.
 */
export function folderMenu(
  folder: ResourceMenuFolder | null,
  {
    starred,
    readOnly,
    still,
  }: { starred?: boolean; readOnly?: boolean; still?: boolean } = {},
): ResourceMenuRow[] {
  const rows: ResourceMenuRow[] = [row("open")];
  if (folder === null) return rows;
  if (still) return [...rows, row("copy-link")];
  const drive = !!folder.drive_folder_id;
  const manages = folder.my_level === "manage";

  if (drive) rows.push(row("open-in-drive"));
  rows.push(row("copy-link"));
  if (readOnly) return rows;
  if (folder.my_can_add && !drive) rows.push(row("new-folder"));
  if (folder.my_can_add) rows.push(row("upload-here"));
  if (manages && !drive) rows.push(row("rename"));
  if (starred !== undefined) rows.push(row(starred ? "unstar" : "star"));
  if (manages) {
    rows.push(row(folder.pinned_at ? "unpin" : "pin"));
    rows.push(row("access", FOLDER_ACCESS_LABEL));
  }
  if (manages && !drive) rows.push(row("delete"));
  return rows;
}
