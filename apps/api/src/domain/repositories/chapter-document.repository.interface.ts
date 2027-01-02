import type {
  ChapterDocument,
  DocumentsSummary,
  MinutesRowLists,
} from '../entities/chapter-document.entity';

export const CHAPTER_DOCUMENT_REPOSITORY = 'CHAPTER_DOCUMENT_REPOSITORY';

export interface ChapterDocumentFilter {
  folder?: string | null;
  /** Case-insensitive substring match on `title`. */
  search?: string;
  /**
   * Leave out the rows that file a meeting's minutes (#5949): for a client
   * that didn't ask for them, such as a phone build from before they existed.
   */
  filesOnly?: boolean;
}

/**
 * What deciding whether a viewer sees a file reads of it (`canSeeDocument`),
 * and its id for paging: the narrow row `ChapterDocumentService.hasVisible`
 * walks, so asking "is there any" doesn't carry every column of a big drive.
 */
export type ChapterDocumentAccessFacts = Pick<
  ChapterDocument,
  | 'id'
  | 'folder'
  | 'who_can_see'
  | 'also_seen_by'
  | 'uploaded_by'
  | 'drive_file_id'
  | 'drive_link_status'
  | 'meeting_id'
  | 'event_id'
>;

export interface IChapterDocumentRepository {
  findById(id: string, chapterId: string): Promise<ChapterDocument | null>;
  /** The chapter's documents among `ids`; ids in another chapter or gone are left out. */
  findByIds(ids: string[], chapterId: string): Promise<ChapterDocument[]>;
  findByChapter(
    chapterId: string,
    filter?: ChapterDocumentFilter,
  ): Promise<ChapterDocument[]>;
  /**
   * What Resources opens with for `userId`, unjudged: the caller keeps the
   * rows and counts the member may see.
   */
  findSummary(chapterId: string, userId: string): Promise<DocumentsSummary>;
  /**
   * One page of the chapter's files (no minutes rows), in id order after
   * `after`, carrying only what visibility reads (#7112).
   */
  findFilePage(
    chapterId: string,
    after: string | null,
    limit: number,
  ): Promise<ChapterDocumentAccessFacts[]>;
  /** The row that files `storagePath` in the chapter, if any (#3399). */
  findByStoragePath(
    storagePath: string,
    chapterId: string,
  ): Promise<ChapterDocument | null>;
  /**
   * Files a document. When `storage_path` is already filed in the chapter, it
   * returns that row instead of a second one (#3399).
   */
  create(data: Partial<ChapterDocument>): Promise<ChapterDocument>;
  delete(id: string, chapterId: string): Promise<void>;
  /** Deletes the chapter's documents among `ids`, all in one write. */
  deleteMany(ids: readonly string[], chapterId: string): Promise<void>;
  /** The chapter's documents filed in any of `folders` (by name). */
  findInFolders(
    chapterId: string,
    folders: readonly string[],
  ): Promise<ChapterDocument[]>;
  /**
   * Files a meeting's posted minutes as a document, or follows its name when
   * filed already (`file_minutes_document`, #5949). The document's id, or
   * `null` when the minutes aren't the chapter's or aren't posted.
   */
  fileMinutes(chapterId: string, meetingId: string): Promise<string | null>;
  /**
   * Files up to `limit` posted minutes that have no row yet, in every
   * chapter (`file_unfiled_minutes`); how many it filed.
   */
  fileUnfiledMinutes(limit: number): Promise<number>;
  /**
   * The chapter's copies of its connected Google Drive folder's files
   * (#5157). Files added by their own link (#5434) aren't the folder's.
   */
  findDriveCopies(chapterId: string): Promise<ChapterDocument[]>;
  /** Those copies that have a who-can-see list of their own. */
  findDriveCopiesWithList(chapterId: string): Promise<ChapterDocument[]>;
  /** The chapter's document copied from this Drive file, if any. */
  findByDriveFileId(
    chapterId: string,
    driveFileId: string,
  ): Promise<ChapterDocument | null>;
  /**
   * The chapter's files in a folder whose title holds any of `words`, newest
   * first (#8555); minutes are left out. A word is letters and digits only.
   */
  findByTitleWords(
    chapterId: string,
    words: readonly string[],
    limit: number,
  ): Promise<ChapterDocument[]>;
  /** The folder of the last file `userId` added to one, minutes left out. */
  findLastFolderOf(chapterId: string, userId: string): Promise<string | null>;
  /** The Drive file ids the chapter added by link (#5434). */
  findLinkedDriveFileIds(chapterId: string): Promise<Set<string>>;
  /**
   * Rewrites a Drive copy after the sync replaced, renamed or refiled it.
   * False when no such copy is in the chapter (deleted since it was read).
   */
  updateDriveCopy(
    id: string,
    chapterId: string,
    patch: Pick<
      Partial<ChapterDocument>,
      | 'title'
      | 'folder'
      | 'storage_path'
      | 'content_type'
      | 'byte_size'
      | 'drive_modified_at'
      | 'drive_url'
      | 'drive_held_folder_id'
      | 'drive_link_status'
      | 'drive_synced_at'
    >,
  ): Promise<boolean>;
  /**
   * Pins (an ISO time) or unpins (null) a document for the chapter (#3934).
   * Null when no document with that id is in the chapter, including one
   * deleted since the caller read it.
   */
  setPinnedAt(
    id: string,
    chapterId: string,
    pinnedAt: string | null,
  ): Promise<ChapterDocument | null>;
  /** Rename or refile an upload or linked file; `null` for a folder copy or a miss. */
  updateFiling(
    id: string,
    chapterId: string,
    patch: Pick<Partial<ChapterDocument>, 'title' | 'folder'>,
  ): Promise<ChapterDocument | null>;
  /** Refile uploads and linked files into `folder`; folder copies are skipped. */
  moveMany(
    ids: string[],
    chapterId: string,
    folder: string | null,
  ): Promise<ChapterDocument[]>;
  /**
   * Points an uploaded file at a new version's stored file (#6055), only
   * while it still files `currentPath`, so two versions racing can't both
   * win. Never a Drive copy, a linked file or a meeting's minutes. `null`
   * when no such row matched.
   */
  replaceFile(
    id: string,
    chapterId: string,
    currentPath: string,
    file: Pick<
      Partial<ChapterDocument>,
      'storage_path' | 'content_type' | 'byte_size'
    >,
  ): Promise<ChapterDocument | null>;
  /** Sets the readers one file adds past its lists (#7890; `null`: none). */
  setAlsoSeenBy(
    id: string,
    chapterId: string,
    alsoSeenBy: string[] | null,
  ): Promise<ChapterDocument | null>;
  /**
   * The lists of the rows that file `meetingIds`' minutes (#7889), narrow
   * rows read in chunks: what `MeetingService` judges a reader by. Minutes
   * not filed yet have no row.
   */
  findMinutesLists(
    chapterId: string,
    meetingIds: readonly string[],
  ): Promise<MinutesRowLists[]>;
  /**
   * The chapter's rows a member may open without passing their folder's list:
   * those that add readers (#7890), and files uploaded to an event (#7974).
   */
  findOpenPastFolder(chapterId: string): Promise<ChapterDocument[]>;
  /** Sets one file's own who can see (`null`: the same as its folder). */
  setWhoCanSee(
    id: string,
    chapterId: string,
    whoCanSee: string[] | null,
  ): Promise<ChapterDocument | null>;
}
