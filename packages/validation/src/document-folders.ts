/**
 * What joins a Documents folder's path in its name (#5220, #5337): Google
 * Drive sync names a subfolder by its path ("Chapter files / Rush / 2024",
 * `folderPath` in the API's `google-drive-sync.service.ts`), and both apps
 * split on it to draw the folders as a tree (`@repo/hooks/document-folder-tree`).
 * One constant, so the two sides can't drift apart and silently flatten the tree.
 */
export const DOCUMENT_FOLDER_PATH_SEPARATOR = " / ";

/**
 * What stands for the middle of a synced folder's path too long to name
 * whole (`DOCUMENT_FOLDER_NAME_MAX`; "Chapter files / … / 2025 / Flyers",
 * `folderPath` in the API's sync). No folder is named by it alone, so Resources draws the folders
 * named past it as one "…" row (`@repo/hooks/resources-browse`). One
 * constant, as the separator is, so the sync and the screens can't drift.
 */
export const DOCUMENT_FOLDER_PATH_ELLIPSIS = "…";

/**
 * A Documents folder name's longest length, its whole path included
 * ("Chapter files / Rush / 2024"): what the API's folder routes accept, what
 * a folder made inside another must fit in, and what Drive sync shortens a
 * path to, which a real chapter's Drive should never reach. 100 until
 * 2027-01-01, when almost half of one chapter's 1,000 Drive folders were
 * shortened, so Resources drew them together in one "…" row instead of where
 * they belong. The name is in a unique index, whose entries stop at about
 * 2,700 bytes, and one character can take four.
 */
export const DOCUMENT_FOLDER_NAME_MAX = 600;

/**
 * The chapter's Minutes folder's `minutes_series_key`: what the minutes flow
 * files the Minutes folder under (a repeating meeting's own folder has its
 * series key), and what Resources' `?type=minutes` stands in. One constant
 * for the API and both apps, so a link can't silently miss the folder.
 */
export const MINUTES_ROOT_SERIES_KEY = "root";

/** The names the minutes flow gives or takes over for the Minutes folder. */
const MINUTES_FOLDER_NAMES: readonly string[] = ["minutes", "meeting minutes"];

/** Whether a folder has one of them, and not a name an officer chose. */
export function isMinutesFolderName(name: string): boolean {
  return MINUTES_FOLDER_NAMES.includes(name.trim().toLowerCase());
}
