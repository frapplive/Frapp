import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { PLACE_PATHS } from "../../shell/pages";

/**
 * Backwork's addresses in the new look (3C12 and 3C13, #7304 and #7305).
 * The view is Resources' second, at `/documents?view=backwork`, so Back and
 * a link both land on it; with the preview on, today's `/backwork` is sent
 * there (`preview.js`). Bulk upload keeps today's address.
 */
export const BACKWORK_VIEW = "backwork";

export const BACKWORK_VIEW_PATH = `${PLACE_PATHS.resources}?${WEB_ADDRESS_PARAMS.documents.view}=${BACKWORK_VIEW}`;

export const BACKWORK_UPLOAD_PATH = "/backwork/upload";

/**
 * An admin's clean-up list over the Backwork view (#7713): every department
 * and professor, with rename, merge and Delete for one no file uses
 * (`backwork-cleanup.tsx`). `panel` is Resources' own key; with
 * `view=backwork` it is never Upload's (`panel=upload`), which opens over
 * Documents only.
 */
export const BACKWORK_CLEANUP_PANEL = "cleanup";

export const BACKWORK_CLEANUP_PATH = `${BACKWORK_VIEW_PATH}&${WEB_ADDRESS_PARAMS.documents.panel}=${BACKWORK_CLEANUP_PANEL}`;
