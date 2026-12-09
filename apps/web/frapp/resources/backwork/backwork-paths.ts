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
 * Today's clean-up list (`?panel=cleanup`), where an admin deletes a
 * professor or department no file uses. The new look renames and merges
 * from a row's menu; the list with Delete stays on today's page until the
 * sweep, and the Backwork view's "..." hands off to it.
 */
export const BACKWORK_CLEANUP_PATH = `/backwork?${WEB_ADDRESS_PARAMS.backwork.panel}=cleanup`;
