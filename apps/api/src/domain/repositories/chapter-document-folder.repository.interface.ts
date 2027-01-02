import type {
  ChapterDocumentFolder,
  ChapterDocumentFolderAccess,
  ChapterDocumentFolderAccessResult,
  ChapterDocumentFolderInsideResult,
} from '../entities/chapter-document.entity';

export const CHAPTER_DOCUMENT_FOLDER_REPOSITORY =
  'CHAPTER_DOCUMENT_FOLDER_REPOSITORY';

/**
 * A rename goes through `rename`, which re-files the documents with it, and
 * the three lists through `setAccess`, which writes them under the folder's
 * lock (#6449), so neither is a field here.
 */
interface ChapterDocumentFolderUpdate {
  sort_order?: number;
  /** Where Drive sync found a synced folder (#6598). */
  drive_parent_id?: string | null;
}

export interface IChapterDocumentFolderRepository {
  findByChapter(chapterId: string): Promise<ChapterDocumentFolder[]>;
  /**
   * The folders deciding who sees a few files reads: those named in `names`
   * and those whose id is in `ids`. It may answer with more, up to the whole
   * chapter's, and does whenever a name comes back with no folder: a missing
   * folder reads as open, so it is never taken from the narrow read alone.
   */
  findAmong(
    chapterId: string,
    names: readonly string[],
    ids: readonly string[],
  ): Promise<ChapterDocumentFolder[]>;
  findById(
    id: string,
    chapterId: string,
  ): Promise<ChapterDocumentFolder | null>;
  /**
   * The name and who-can-see list of each of the chapter's folders that has
   * a list (#7112): all `hasVisible` needs, since a folder without one is
   * open, as a name no folder holds is. Narrow rows, no name filter, read in
   * pages.
   */
  findRestrictedLists(
    chapterId: string,
  ): Promise<Pick<ChapterDocumentFolder, 'name' | 'who_can_see'>[]>;
  /**
   * Chapter-first, matching `IBackworkProfessorRepository.findByName` and the
   * other chapter-scoped lookups. Both args are `string`; transposing them is
   * a silent miss, not a type error.
   */
  findByName(
    chapterId: string,
    name: string,
  ): Promise<ChapterDocumentFolder | null>;
  create(data: {
    chapter_id: string;
    name: string;
    sort_order: number;
    who_can_see?: string[] | null;
    /** For a folder Drive sync mirrors (#5220). */
    drive_folder_id?: string | null;
  }): Promise<ChapterDocumentFolder>;
  /**
   * Makes the folder that mirrors `driveFolderId` inside `parentId`, starting
   * with its three lists, read under the parent's lock
   * (`create_drive_folder_inside`), and placed in its Drive folder (#6598).
   * `name` is the whole path. Null when the parent isn't in the chapter any
   * more. A name the chapter uses is a unique
   * violation (23505).
   */
  createSyncedInside(
    parentId: string,
    chapterId: string,
    name: string,
    sortOrder: number,
    driveFolderId: string,
  ): Promise<ChapterDocumentFolder | null>;
  /**
   * Makes a folder inside `parentId`, named under the parent's name and
   * starting with its three lists, read and written under the parent's lock
   * (`create_document_folder_inside`, #6449). `sortOrder` null puts it at the
   * end of the chapter's order. A name the chapter uses is a unique violation
   * (23505).
   */
  createInside(
    parentId: string,
    chapterId: string,
    name: string,
    sortOrder: number | null,
    nameMax: number,
  ): Promise<ChapterDocumentFolderInsideResult>;
  update(
    id: string,
    chapterId: string,
    data: ChapterDocumentFolderUpdate,
  ): Promise<ChapterDocumentFolder>;
  /**
   * Renames the folder and re-files its documents in one transaction
   * (`rename_document_folder`), so a restricted folder's files are never under
   * a name no folder claims. A name the chapter uses is a unique violation
   * (23505) and changes nothing. Null when the folder isn't in the chapter.
   */
  rename(
    id: string,
    chapterId: string,
    name: string,
  ): Promise<ChapterDocumentFolder | null>;
  /**
   * Moves the folder's documents to the top level, carrying a restricted
   * folder's list onto them, and deletes it, in one transaction
   * (`delete_document_folder`). False when the folder isn't in the chapter.
   */
  deleteMovingDocuments(id: string, chapterId: string): Promise<boolean>;
  /**
   * Pins (an ISO time) or unpins (null) a folder for the chapter (#3934).
   * Null when no folder with that id is in the chapter, including one deleted
   * since the caller read it.
   */
  setPinnedAt(
    id: string,
    chapterId: string,
    pinnedAt: string | null,
  ): Promise<ChapterDocumentFolder | null>;
  /**
   * Saves a folder's three lists in one transaction under its lock
   * (`set_document_folder_access`, #6449), only while they are still
   * `expected`: the caller checked what it may save against those. Of
   * `insideIds` (the folders inside it the caller sees), those that held the
   * same lists take them too.
   */
  setAccess(
    id: string,
    chapterId: string,
    expected: ChapterDocumentFolderAccess,
    next: ChapterDocumentFolderAccess,
    insideIds: string[],
  ): Promise<ChapterDocumentFolderAccessResult>;
}
