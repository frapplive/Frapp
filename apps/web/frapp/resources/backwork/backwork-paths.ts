import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { PLACE_PATHS } from "../../shell/pages";

/**
 * Backwork's addresses, inside Resources': `/documents?view=backwork`, and
 * `&class=MATH 2010` for one class. The old `/backwork` is sent there
 * (`flip-map.js`). Bulk upload keeps its address.
 */
export const BACKWORK_VIEW = "backwork";

export const BACKWORK_VIEW_PATH = `${PLACE_PATHS.resources}?${WEB_ADDRESS_PARAMS.documents.view}=${BACKWORK_VIEW}`;

/** One class, by its key (`backworkClassKey`). */
export function backworkClassPath(key: string): string {
  return `${BACKWORK_VIEW_PATH}&${WEB_ADDRESS_PARAMS.documents.class}=${encodeURIComponent(key)}`;
}

/** One file, by its id, to read in the middle. */
export function backworkFilePath(id: string): string {
  return `${BACKWORK_VIEW_PATH}&${WEB_ADDRESS_PARAMS.documents.file}=${encodeURIComponent(id)}`;
}

export const BACKWORK_UPLOAD_PATH = "/backwork/upload";

/**
 * An admin's clean-up list over Backwork (#7713): every department
 * and professor, with rename, merge and Delete for one no file uses
 * (`backwork-cleanup.tsx`). `panel` is Resources' own key; with
 * `view=backwork` it is never Upload's (`panel=upload`), which opens over
 * Documents only.
 */
export const BACKWORK_CLEANUP_PANEL = "cleanup";

export const BACKWORK_CLEANUP_PATH = `${BACKWORK_VIEW_PATH}&${WEB_ADDRESS_PARAMS.documents.panel}=${BACKWORK_CLEANUP_PANEL}`;
