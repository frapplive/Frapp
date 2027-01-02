import type { GoogleDriveAccessEntry } from '../adapters/google-drive.interface';

/**
 * A chapter whose Google Drive access follows Frapp (#6598;
 * `spec/behavior/chapter-docs.md` § Access in Google Drive). No row: off.
 *
 * - `review`: an officer asked who would lose access. Frapp reads the folders
 *   and changes nothing.
 * - `on`: who opens each folder in Drive is who sees it in Frapp.
 */
export type ChapterDriveAccessState = 'review' | 'on';

/**
 * Why a run stopped, as an officer can act on it:
 * - `make_editor`: Frapp is a Viewer on the folder, or its owner stopped
 *   Editors from sharing.
 * - `shared_drive`: the folder is in a shared drive, where an Editor can't
 *   limit a folder.
 * - `no_access`: Frapp can't see the folder at all.
 * - `folder`: Google refuses one folder (`problem_folder_id`); the rest match.
 * - `nobody`: no member has a Google account, so a run would empty the Drive.
 * - `waiting`: the folder copy hasn't read where every folder sits yet.
 * - `google`: Google is refusing or unreachable; it is tried again by itself.
 */
export const DRIVE_ACCESS_PROBLEMS = [
  'make_editor',
  'shared_drive',
  'no_access',
  'folder',
  'nobody',
  'waiting',
  'google',
] as const;
export type ChapterDriveAccessProblem = (typeof DRIVE_ACCESS_PROBLEMS)[number];

export interface ChapterDriveAccess {
  chapter_id: string;
  /** The connected folder it was turned on for. */
  folder_id: string;
  state: ChapterDriveAccessState;
  /** Who asked for the review, then who turned it on. */
  requested_by: string;
  /** Counts the changes in Frapp that could move someone's access. */
  revision: number;
  /** When there is something to do; null when nothing is known to have changed. */
  due_at: string | null;
  /** The next daily check; for a review, when it is dropped unanswered. */
  check_due_at: string;
  /** A folder last read before this is read again. */
  read_since: string;
  lease_until: string | null;
  lease_token: string | null;
  folders_total: number;
  folders_left: number;
  /** When every folder last matched Frapp; for a review, when it was ready. */
  checked_at: string | null;
  problem: ChapterDriveAccessProblem | null;
  /** The Drive folder the problem is about. */
  problem_folder_id: string | null;
  problem_since: string | null;
  created_at: string;
}

/** Who could open one Drive folder when Frapp last read or changed it. */
export interface ChapterDriveAccessFolder {
  chapter_id: string;
  drive_folder_id: string;
  limited: boolean;
  /**
   * The entries on the folder itself; on the connected folder, those from
   * above it too.
   */
  entries: GoogleDriveAccessEntry[];
  /**
   * Google's ids for the accounts on it that Frapp added. They come off a
   * folder that leaves the connected one, and whoever its owner has on it stays.
   */
  added: string[];
  read_at: string;
}

/** What Google said about one mailbox Frapp shares with. */
export interface ChapterDriveAccessAccount {
  chapter_id: string;
  /** The mailbox (`mailboxOf`), not the address as typed. */
  email: string;
  permission_id: string | null;
  refused_at: string | null;
}
