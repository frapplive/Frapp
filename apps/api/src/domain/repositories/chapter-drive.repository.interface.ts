import type { ChapterDriveConnection } from '../entities/chapter-drive-connection.entity';

export const CHAPTER_DRIVE_REPOSITORY = 'CHAPTER_DRIVE_REPOSITORY';

/** What a sync, or a failed one, writes back to its connection. */
export interface ChapterDriveSyncResult {
  status?: 'active' | 'no_access';
  folder_name?: string;
  last_synced_at?: string;
  last_error?: string | null;
  synced_count?: number;
  skipped_count?: number;
  /** Folders Google wouldn't open. */
  folders_left_out?: number;
  /** Folders in it that another chapter connected first. */
  folders_elsewhere?: number;
  /** Set to bring the next sync forward (more to copy) or push it back. */
  sync_due_at?: string;
}

export interface IChapterDriveRepository {
  /** The chapter's live (not disconnecting) connection. */
  findLive(chapterId: string): Promise<ChapterDriveConnection | null>;
  /** The chapter's connection, a disconnecting one included. */
  findAny(chapterId: string): Promise<ChapterDriveConnection | null>;
  create(data: {
    chapter_id: string;
    folder_id: string;
    folder_name: string;
    connected_by: string;
    who_can_see: string[] | null;
  }): Promise<ChapterDriveConnection>;
  /**
   * Whether any of `folderIds` already feeds another chapter: another
   * chapter's live connected folder, or a folder a live connection's sync
   * copied in (#5185).
   */
  folderTakenElsewhere(
    chapterId: string,
    folderIds: string[],
  ): Promise<boolean>;
  /**
   * The folders other chapters connected before `connectedAt` and still
   * have live. The first chapter to connect a folder keeps it: a later
   * connection whose tree holds it skips it (#5185).
   */
  folderIdsConnectedEarlierElsewhere(
    chapterId: string,
    connectedAt: string,
  ): Promise<Set<string>>;
  /** Makes the chapter's live connection due now. False when there is none. */
  markDue(chapterId: string, now: Date): Promise<boolean>;
  /**
   * Turns the chapter's `no_access` connection back `active` and due now,
   * once the officer shared the folder with Frapp again (#5583). False when
   * it isn't `no_access`.
   */
  restoreAccess(chapterId: string, now: Date): Promise<boolean>;
  /** Turns the chapter's live connection `disconnecting`. False when none. */
  disconnect(chapterId: string, now: Date): Promise<boolean>;
  /** Leases due and disconnecting connections to this worker. */
  claim(
    now: Date,
    limit: number,
    leaseSeconds: number,
  ): Promise<ChapterDriveConnection[]>;
  /**
   * Keeps a claimed connection until `until`. False when the claim `token`
   * names isn't the row's any more: another worker has it, or nobody does.
   * `soFar` is what a copying pass can say already, and with it the answer is
   * false too once an officer disconnected; null for a pass cleaning up.
   */
  renewLease(
    id: string,
    token: string,
    until: Date,
    soFar: Pick<ChapterDriveSyncResult, 'synced_count'> | null,
  ): Promise<boolean>;
  /**
   * Writes a sync's result and releases the lease, if `token` still holds it.
   * A disconnecting row takes no result, only the release.
   */
  finishSync(
    id: string,
    token: string,
    result: ChapterDriveSyncResult,
  ): Promise<void>;
  /** Releases the lease `token` holds, without a result (the sync broke). */
  releaseLease(id: string, token: string): Promise<void>;
  /** Deletes a disconnected connection once its copies are gone. */
  delete(id: string): Promise<void>;
}
