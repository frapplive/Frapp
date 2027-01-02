import type {
  ChapterDriveAccess,
  ChapterDriveAccessAccount,
  ChapterDriveAccessFolder,
} from '../entities/chapter-drive-access.entity';

export const CHAPTER_DRIVE_ACCESS_REPOSITORY =
  'CHAPTER_DRIVE_ACCESS_REPOSITORY';

/** What a run writes back when it stops. */
export type ChapterDriveAccessResult = Pick<
  ChapterDriveAccess,
  | 'due_at'
  | 'folders_total'
  | 'folders_left'
  | 'problem'
  | 'problem_folder_id'
  | 'problem_since'
> &
  Partial<Pick<ChapterDriveAccess, 'checked_at'>>;

/** Who opens a chapter's Drive folders (`chapter_drive_access`, #6598). */
export interface IChapterDriveAccessRepository {
  /** The chapter's row; null while access is off. */
  find(chapterId: string): Promise<ChapterDriveAccess | null>;
  /**
   * Starts reading the folders for a review, or starts a finished one over.
   * Null when access is on already.
   */
  startReview(review: {
    chapter_id: string;
    folder_id: string;
    requested_by: string;
    now: Date;
    /** When it is dropped unanswered. */
    drop_at: Date;
  }): Promise<ChapterDriveAccess | null>;
  /** Turns a finished review on. False when there isn't one any more. */
  turnOn(
    review: Pick<
      ChapterDriveAccess,
      'chapter_id' | 'revision' | 'folders_total'
    >,
    userId: string,
    now: Date,
    nextCheck: Date,
  ): Promise<boolean>;
  /** Deletes the row, and what was read with it. False when there was none. */
  turnOff(chapterId: string): Promise<boolean>;

  // The worker's.

  /** Leases chapters with something to read or change. */
  claim(
    now: Date,
    limit: number,
    leaseSeconds: number,
  ): Promise<ChapterDriveAccess[]>;
  /**
   * Keeps the lease until `until` and says which revision the chapter is at.
   * Null when the lease is someone else's now, or access was turned off.
   */
  renew(
    chapterId: string,
    leaseToken: string,
    until: Date,
    progress?: Pick<ChapterDriveAccess, 'folders_total' | 'folders_left'>,
  ): Promise<number | null>;
  /**
   * Writes a run's result and gives the lease back. A change saved since
   * `revision` keeps the chapter due, and the result is left out.
   */
  finish(
    chapterId: string,
    leaseToken: string,
    revision: number,
    result: ChapterDriveAccessResult,
  ): Promise<void>;

  /** Deletes a claimed row: the folder it was for isn't connected any more. */
  end(chapterId: string, leaseToken: string): Promise<void>;

  findFolders(chapterId: string): Promise<ChapterDriveAccessFolder[]>;
  saveFolder(folder: ChapterDriveAccessFolder): Promise<void>;
  deleteFolder(chapterId: string, driveFolderId: string): Promise<void>;
  findAccounts(chapterId: string): Promise<ChapterDriveAccessAccount[]>;
  saveAccount(account: ChapterDriveAccessAccount): Promise<void>;
  /** Forgets that Google refused a mailbox, so it is asked again. */
  forgetAccount(chapterId: string, mailbox: string): Promise<void>;
  /** Each member's own Google account, from how they sign in. */
  findGoogleAccounts(
    chapterId: string,
  ): Promise<{ user_id: string; email: string }[]>;
}
