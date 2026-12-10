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
 * whole ("Chapter files / … / 2025 / Flyers", `folderPath` in the API's
 * sync). No folder is named by it alone, so Resources draws the folders
 * named past it as one "…" row (`@repo/hooks/resources-browse`). One
 * constant, as the separator is, so the sync and the screens can't drift.
 */
export const DOCUMENT_FOLDER_PATH_ELLIPSIS = "…";

/**
 * A Documents folder name's longest length, its whole path included
 * ("Chapter files / Rush / 2024"): what the API's folder routes accept, what
 * Drive sync shortens a deep path to, and what a folder made inside another
 * (`POST /v1/documents/folders` with `inside_folder_id`) must fit in.
 */
export const DOCUMENT_FOLDER_NAME_MAX = 100;

/**
 * The chapter's Minutes folder's `minutes_series_key`: what the minutes flow
 * files the Minutes folder under (a repeating meeting's own folder has its
 * series key), and what Resources' `?type=minutes` stands in. One constant
 * for the API and both apps, so a link can't silently miss the folder.
 */
export const MINUTES_ROOT_SERIES_KEY = "root";
