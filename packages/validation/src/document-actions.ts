/**
 * Who may do what to a file in Documents (`spec/behavior/chapter-docs.md`
 * § Folder levels, § Rename and move, § Google Drive). The API refuses by
 * these, and the file's menu (`fileMenu` in `@repo/hooks`) and the minutes'
 * readers offer by them, so none offers what the API refuses. The menu leaves
 * out a row with nothing to choose: Move with nowhere to put the file, and
 * Who can see for someone its choices aren't read for. Who can see the file
 * at all is asked first and only by the API (its `document-access.ts`).
 */

/** What a member may do in a folder they see, lowest first. */
export const FOLDER_LEVELS = ["view", "edit", "manage"] as const;
export type FolderLevel = (typeof FOLDER_LEVELS)[number];

/** Whether `level` is `least` or higher; no level (a folder not seen) never is. */
export function levelAtLeast(
  level: FolderLevel | null,
  least: FolderLevel,
): boolean {
  return (
    level !== null &&
    FOLDER_LEVELS.indexOf(level) >= FOLDER_LEVELS.indexOf(least)
  );
}

/** The fields of a document these rules read. */
export type DocumentOrigin = {
  uploaded_by?: string | null;
  drive_file_id?: string | null;
  drive_link_status?: string | null;
  meeting_id?: string | null;
  event_id?: string | null;
};

/** Whether the file comes from Google Drive, by its folder or by its link. */
export function isDriveCopy(
  doc: Pick<DocumentOrigin, "drive_file_id">,
): boolean {
  return !!doc.drive_file_id;
}

/**
 * A copy from the chapter's connected Drive folder (#5157): Drive owns its
 * name, folder and existence, and whoever connected the folder is filed as
 * its uploader without owning it. A file added by its own link (#5434) has a
 * `drive_link_status` and is not one.
 */
export function isDriveFolderCopy(
  doc: Pick<DocumentOrigin, "drive_file_id" | "drive_link_status">,
): boolean {
  return isDriveCopy(doc) && !doc.drive_link_status;
}

/**
 * Whether `userId` is the file's own uploader, who always sees it and may set
 * its list. A file the member added by its Drive link (#5434) is theirs, as an
 * upload is; a folder copy is filed under whoever connected the folder and is
 * nobody's in that sense.
 */
export function isOwnUpload(
  doc: Pick<
    DocumentOrigin,
    "uploaded_by" | "drive_file_id" | "drive_link_status"
  >,
  userId: string | null,
): boolean {
  return !!userId && doc.uploaded_by === userId && !isDriveFolderCopy(doc);
}

export type DocumentAction =
  "rename" | "move" | "new-version" | "access" | "readers" | "pin" | "delete";

/**
 * The level in the file's folder each action takes, and whether its uploader
 * may do it at any level. A new version stores a file, so an uploader also
 * needs Upload documents for it; deleting and pinning were never theirs.
 */
export const DOCUMENT_ACTION_RULES = {
  rename: { level: "edit", uploader: true },
  move: { level: "edit", uploader: true },
  "new-version": { level: "edit", uploader: "with-upload" },
  access: { level: "manage", uploader: true },
  readers: { level: "manage", uploader: true },
  pin: { level: "manage", uploader: false },
  delete: { level: "edit", uploader: false },
} as const satisfies Record<
  DocumentAction,
  { level: FolderLevel; uploader: boolean | "with-upload" }
>;

/** Whether the action is theirs as the file's uploader, whatever their level. */
export function uploaderMay(
  action: DocumentAction,
  doc: DocumentOrigin,
  who: { userId: string | null; uploads: boolean },
): boolean {
  const { uploader } = DOCUMENT_ACTION_RULES[action];
  return (
    uploader !== false &&
    (uploader === true || who.uploads) &&
    isOwnUpload(doc, who.userId)
  );
}

/**
 * What about the file itself rules the action out for everyone, or `null`.
 * - `minutes`: a meeting's minutes are renamed, shared and deleted as minutes,
 *   and have no file to replace. Their row can still be moved and pinned.
 * - `event`: a file added to an event is opened by whoever the event invites,
 *   in place of any list (#7974).
 * - `drive`: Drive owns a folder copy's name, place and existence, and any
 *   Drive file's name and content.
 */
export function documentActionBlock(
  action: DocumentAction,
  doc: DocumentOrigin,
): "minutes" | "event" | "drive" | null {
  const minutes = !!doc.meeting_id;
  switch (action) {
    case "rename":
    case "new-version":
      return minutes ? "minutes" : isDriveCopy(doc) ? "drive" : null;
    case "move":
      return isDriveFolderCopy(doc) ? "drive" : null;
    case "delete":
      return minutes ? "minutes" : isDriveFolderCopy(doc) ? "drive" : null;
    case "access":
      return minutes ? "minutes" : doc.event_id ? "event" : null;
    case "readers":
    case "pin":
      return null;
  }
}

/** Whether the member may do it: nothing about the file stops it, and it is theirs or their level reaches. */
export function mayDoToDocument(
  action: DocumentAction,
  doc: DocumentOrigin,
  who: { userId: string | null; level: FolderLevel | null; uploads: boolean },
): boolean {
  return (
    documentActionBlock(action, doc) === null &&
    (uploaderMay(action, doc, who) ||
      levelAtLeast(who.level, DOCUMENT_ACTION_RULES[action].level))
  );
}
