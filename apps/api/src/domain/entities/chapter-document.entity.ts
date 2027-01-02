import { MINUTES_ROOT_SERIES_KEY } from '@repo/validation';
export interface ChapterDocument {
  id: string;
  chapter_id: string;
  title: string;
  description: string | null;
  folder: string | null;
  /** The stored file's path, or null on a meeting's minutes (`meeting_id`). */
  storage_path: string | null;
  /** Who uploaded the file, or null on a meeting's minutes. */
  uploaded_by: string | null;
  created_at: string;
  /** MIME type, client-declared at upload (e.g. `application/pdf`). */
  content_type: string | null;
  /** File size in bytes, client-declared at upload. */
  byte_size: number | null;
  /**
   * The name of one of the chapter's document types
   * (`ChapterDocumentType`), or null. Rows filed before the list may hold
   * another spelling of a type (by key), which rename and delete still match.
   */
  document_type: string | null;
  /**
   * The date this document took effect, distinct from `created_at` (upload
   * time). User-supplied; never inferred.
   */
  effective_date: string | null;
  /**
   * When an officer pinned this document for the whole chapter, or null.
   * `spec/behavior/chapter-docs.md` § Pinned and starred (#3934).
   */
  pinned_at: string | null;
  /**
   * The Google Drive file this document is a copy of, or null for an upload
   * (#5157; `spec/behavior/chapter-docs.md` § Google Drive folder). Drive owns
   * a copy: the sync replaces, refiles and removes it, and nobody deletes it
   * in Frapp.
   */
  drive_file_id: string | null;
  /** The Drive file's modified time when it was last copied. */
  drive_modified_at: string | null;
  /** The file's page in Google Drive. */
  drive_url: string | null;
  /**
   * Set on a Drive copy that Drive moved into a folder more people may see
   * (#5220): that folder's id (not its name, which the copy's reader may not
   * be allowed to see). The copy stays in its folder, at its old list, until
   * someone who manages documents opens it up.
   */
  drive_held_folder_id: string | null;
  /**
   * Set on a document added by its Drive link (#5434;
   * `spec/behavior/chapter-docs.md` § Google Drive file by link), null on an
   * upload or a folder copy. `no_access` once Google answers that Frapp can't
   * see the file any more; the copy stays as it was.
   */
  drive_link_status: 'active' | 'no_access' | null;
  /** When a linked document last matched its Drive file. */
  drive_synced_at: string | null;
  /**
   * Who can see it (#3642): `null` is the same as its folder; a list of
   * `tier:`, `role:` and `group:` entries narrows the folder's, since a member
   * must pass both (`document-access.ts`).
   */
  who_can_see: string[] | null;
  /**
   * Readers the file adds past its folder's list and its own (#7890; Paul,
   * 2026-12-02: a single file can carry more access than its folder): `null`
   * adds nobody, a list admits whoever holds an entry in it. For a minutes
   * row the meeting's invite still applies (`document-access.ts`).
   */
  also_seen_by: string[] | null;
  /**
   * Set on the row that files a meeting's posted minutes (#5949;
   * `spec/behavior/chapter-docs.md` § Minutes), null on a file. Such a row
   * has no file and no uploader, and is seen by members the meeting invites
   * who also pass its lists (`document-access.ts`, #7890).
   */
  meeting_id: string | null;
  /**
   * The event this file was uploaded to (#7974; `spec/behavior/chapter-docs.md`
   * § Event files), or null. Whoever the event invites opens it, in place of
   * its folder's list, so it never has a list of its own; `also_seen_by`
   * still adds readers. The event may since have been deleted.
   */
  event_id: string | null;
}

/** What the minutes read rule reads of the row that files them (#7889). */
export type MinutesRowLists = Pick<
  ChapterDocument,
  'meeting_id' | 'folder' | 'who_can_see' | 'also_seen_by'
>;

/** A row with a stored file: every row but a meeting's minutes. */
export type ChapterDocumentFile = ChapterDocument & {
  storage_path: string;
  uploaded_by: string;
  meeting_id: null;
};

/** The folder files uploaded to an event are filed in, made on first use. */
export const EVENT_FILES_FOLDER = 'Event files';

/** Whether the row is a file, not a meeting's minutes. */
export function isDocumentFile(
  document: ChapterDocument,
): document is ChapterDocumentFile {
  return document.meeting_id === null && document.storage_path !== null;
}

/**
 * A named, ordered folder within a chapter's documents.
 *
 * `ChapterDocument.folder` stores this folder's `name`, not its `id` — see the
 * note in `20260809120000_chapter_document_folders.sql`. Renaming a folder
 * therefore has to rewrite the documents filed under it, which
 * `ChapterDocumentService.updateFolder` does.
 */
export interface ChapterDocumentFolder {
  id: string;
  chapter_id: string;
  name: string;
  sort_order: number;
  created_at: string;
  /** When an officer pinned this folder for the whole chapter, or null (#3934). */
  pinned_at: string | null;
  /**
   * The Google Drive folder this one mirrors, or null (#5220). Sync matches
   * folders by it, so a rename in Drive renames this folder and keeps its
   * list. Its name and place follow Drive's, so it's renamed and deleted in
   * Drive, not in Frapp.
   */
  drive_folder_id: string | null;
  /**
   * The Drive folder a synced one sits in (#6598): null on the connected
   * folder, and until the sync has read it since. Who opens a folder in Drive
   * follows from it; the name can't say, since a deep one is shortened.
   */
  drive_parent_id: string | null;
  /**
   * Who sees the folder and its files (#3642): `null` is everyone who can
   * open Documents, else a list of `tier:`, `role:` and `group:` entries.
   */
  who_can_see: string[] | null;
  /**
   * Who may add, rename, move and delete files here and upload new versions
   * (#6449, `spec/behavior/chapter-docs.md` § Folder levels): `tier:` and
   * `role:` entries. The database keeps it inside `who_can_see` and apart
   * from `can_manage`, so an entry holds one level.
   */
  can_edit: string[];
  /** Who may also pin here and change the folder's lists (#6449). */
  can_manage: string[];
  /**
   * Set on a folder the minutes flow files into (#5949): `root` for the
   * chapter's Minutes folder, or a repeating meeting's series (its first
   * event's id) for that series' folder. Filing finds the folder by it, so a
   * rename sticks. A series folder shows only to a member who sees something
   * in it (`ChapterDocumentService.listFolders`), so a series' name never
   * reaches a member its meetings leave out.
   */
  minutes_series_key: string | null;
}

/** A folder's three lists: who sees it, who edits in it, who manages it. */
export type ChapterDocumentFolderAccess = Pick<
  ChapterDocumentFolder,
  'who_can_see' | 'can_edit' | 'can_manage'
>;

/**
 * What saving a folder's lists did (`set_document_folder_access`, #6449):
 * `saved` with the folder as stored and how many of the folders inside it
 * took the lists or kept their own; `stale` when the folder's lists were no
 * longer the ones the caller read; `missing` when it isn't in the chapter.
 */
export type ChapterDocumentFolderAccessResult =
  | {
      status: 'saved';
      folder: ChapterDocumentFolder;
      inside_changed: number;
      inside_kept: number;
    }
  | { status: 'stale' }
  | { status: 'missing' };

/**
 * What making a folder inside another did (`create_document_folder_inside`,
 * #6449): `created` with the folder; `too_long` when its name under the
 * parent's (as it is now) passes the limit; `missing` when the parent isn't
 * in the chapter.
 */
export type ChapterDocumentFolderInsideResult =
  | { status: 'created'; folder: ChapterDocumentFolder }
  | { status: 'too_long'; parent_name: string }
  | { status: 'missing' };

/** `ChapterDocumentFolder.minutes_series_key` of the chapter's Minutes folder. */
export const MINUTES_ROOT_FOLDER_KEY = MINUTES_ROOT_SERIES_KEY;

/** Whether the folder is a repeating meeting's own, made by the minutes flow. */
export function isMinutesSeriesFolder(
  folder: Pick<ChapterDocumentFolder, 'minutes_series_key'>,
): boolean {
  return (
    folder.minutes_series_key !== null &&
    folder.minutes_series_key !== MINUTES_ROOT_FOLDER_KEY
  );
}

/**
 * One of a chapter's document types (#3642, piece 4). Like folders,
 * `ChapterDocument.document_type` stores the type's `name`, so renaming a type
 * renames it on its documents and deleting one clears it from them
 * (`ChapterDocumentTypeService.update` / `delete`, through the database's
 * `rename_chapter_document_type` / `delete_chapter_document_type`). Names are
 * unique per chapter by key (`documentTypeKey`: case and everything but
 * letters and digits ignored).
 */
export interface ChapterDocumentType {
  id: string;
  chapter_id: string;
  name: string;
  sort_order: number;
  created_at: string;
}

/**
 * One member's star on a folder or a document (#3934). Exactly one of
 * `folder_id` and `document_id` is set (`chapter_document_stars_one_target`).
 * Private to the member: nothing reads another member's stars.
 */
export interface ChapterDocumentStar {
  id: string;
  user_id: string;
  chapter_id: string;
  folder_id: string | null;
  document_id: string | null;
  created_at: string;
}

/** What a star points at: a folder or a document, never both. */
export type ChapterDocumentStarTarget =
  | { folder_id: string; document_id?: never }
  | { document_id: string; folder_id?: never };

/** The caller's stars in their active chapter, as two id lists. */
export interface ChapterDocumentStars {
  folder_ids: string[];
  document_ids: string[];
}

/** A folder's files that have no rule of their own (`followsFolder`). */
export interface DocumentFolderCount {
  /** The folder's name, as `ChapterDocument.folder` holds it. */
  folder: string;
  files: number;
  /** When one of them last changed. */
  changed_at: string;
}

/**
 * What Resources opens with (#7680): a count for each folder in place of its
 * files, and as rows every file with a rule of its own and every one the page
 * names (pinned, starred, in no folder, the last few under each folder of the first level).
 */
export interface DocumentsSummary {
  files: ChapterDocument[];
  counts: DocumentFolderCount[];
}
