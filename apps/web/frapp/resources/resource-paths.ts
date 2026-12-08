import { documentsFolderWebHref, minutesWebHref } from "@repo/validation";
import { currentAppAddress } from "../preview.js";
import { PLACE_PATHS } from "../shell/pages";

/**
 * Resources' addresses on web. `/documents` is the top; `?folder=<key>`
 * stands in a place, keyed as `buildResourceIndex` keys it (a folder's id,
 * or `gap:<id>` for the "…" row), so a renamed folder's link still opens
 * it. A link from before the new look names the folder in full, and still
 * opens (`placeFromParam`).
 */
export const folderPath = documentsFolderWebHref;

/** A meeting's minutes, at today's page until 3B builds its own. */
export const minutesPath = minutesWebHref;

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
