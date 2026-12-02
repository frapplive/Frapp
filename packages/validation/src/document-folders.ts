/**
 * What joins a Documents folder's path in its name (#5220, #5337): Google
 * Drive sync names a subfolder by its path ("Chapter files / Rush / 2024",
 * `folderPath` in the API's `google-drive-sync.service.ts`), and both apps
 * split on it to draw the folders as a tree (`@repo/hooks/document-folder-tree`).
 * One constant, so the two sides can't drift apart and silently flatten the tree.
 */
export const DOCUMENT_FOLDER_PATH_SEPARATOR = " / ";

/**
 * A Documents folder name's longest length, its whole path included
 * ("Chapter files / Rush / 2024"): what the API's folder routes accept, what
 * Drive sync shortens a deep path to, and what a folder made inside another
 * (`POST /v1/documents/folders` with `inside_folder_id`) must fit in.
 */
export const DOCUMENT_FOLDER_NAME_MAX = 100;
