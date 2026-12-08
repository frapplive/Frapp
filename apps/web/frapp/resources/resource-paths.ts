import { MINUTES_LINK_PATH_PREFIX, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { currentAppAddress } from "../preview.js";
import { PLACE_PATHS } from "../shell/pages";

const FOLDER = WEB_ADDRESS_PARAMS.documents.folder;

/**
 * Resources' addresses on web. `/documents` is the top; `?folder=<key>`
 * stands in a place, keyed as `buildResourceIndex` keys it (a folder's id,
 * or `gap:<id>` for the "…" row), so a renamed folder's link still opens
 * it. A link from before the new look names the folder in full, and still
 * opens (`placeFromParam`).
 */
export function folderPath(key: string | null): string {
  return key
    ? `${PLACE_PATHS.resources}?${FOLDER}=${encodeURIComponent(key)}`
    : PLACE_PATHS.resources;
}

/** A meeting's minutes, at today's page until 3B builds its own. */
export function minutesPath(meetingId: string): string {
  return `${MINUTES_LINK_PATH_PREFIX}${encodeURIComponent(meetingId)}`;
}

/** A Drive folder's own page in Google Drive. */
export function driveFolderUrl(driveFolderId: string): string {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(driveFolderId)}`;
}

/**
 * Today's Documents page at `path`, marked to stay on today's app: what the
 * new look hands off to until its own step builds the job (uploading, a
 * new folder, Move, Who can see, connecting Google Drive). `extra` adds its
 * own parameters (`panel=upload`).
 */
export function todaysPage(
  path: string,
  extra?: Readonly<Record<string, string>>,
): string {
  const [pathname = PLACE_PATHS.resources, search = ""] = path.split("?");
  const query = new URLSearchParams(search);
  for (const [key, value] of Object.entries(extra ?? {})) query.set(key, value);
  return currentAppAddress(pathname, query.toString());
}
