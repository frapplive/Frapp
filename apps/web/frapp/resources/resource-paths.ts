import {
  DOCKED_PANELS,
  MINUTES_TYPE_PARAM_VALUE,
  WEB_ADDRESS_PARAMS,
  documentsFolderWebHref,
} from "@repo/validation";
import type { ResourcesPlace, SettingsPageView } from "@repo/hooks";
import { featurePage } from "@repo/hooks/settings-feature-page";
import { settingsPagePath } from "@repo/hooks/settings-pages";
import { newIntentPath, PLACE_PATHS } from "../shell/pages";

/**
 * Resources' addresses on web. `/documents` is the top; `?folder=<key>`
 * stands in a place, keyed as `buildResourceIndex` keys it (a folder's id,
 * or `gap:<id>` for the "…" row), so a renamed folder's link still opens
 * it. A link from before the new look names the folder in full, and still
 * opens (`placeFromParam`).
 */
export const folderPath = documentsFolderWebHref;

/**
 * A place's own address: by the folder's full name, as an older link has it,
 * and the "…" row, which no name opens, by its key.
 */
export function placePath(place: ResourcesPlace): string {
  return folderPath(place.folder?.name ?? place.key);
}

/** Resources standing in `folder` (a full name, a key, or null), plus `extra`. */
function folderWith(
  folder: string | null,
  extra: Readonly<Record<string, string>>,
): string {
  const [pathname = PLACE_PATHS.resources, search = ""] =
    folderPath(folder).split("?");
  const query = new URLSearchParams(search);
  for (const [key, value] of Object.entries(extra)) query.set(key, value);
  return `${pathname}?${query.toString()}`;
}

/** Upload (3C6, #7298) over the place it was opened from. */
export function uploadPath(folder: string | null): string {
  return folderWith(folder, {
    [WEB_ADDRESS_PARAMS.documents.panel]: "upload",
  });
}

/**
 * Import a folder (#7900 row 6) over the place it was opened from, at the
 * address today's panel opens at (`DOCKED_PANELS.documents.import`).
 */
export function importPath(folder: string | null): string {
  return folderWith(folder, {
    [WEB_ADDRESS_PARAMS.documents.panel]: DOCKED_PANELS.documents.import,
  });
}

/**
 * A folder's or a file's Permissions (3C9, #7301), by its
 * id, over the place it was opened from: the address today's page opens the
 * same thing at.
 */
export function accessPath(id: string, folder: string | null): string {
  return folderWith(folder, { [WEB_ADDRESS_PARAMS.documents.access]: id });
}

/**
 * Google Drive's settings over Resources (3C13, #7505), and the review opened
 * from them (#6598): for a Documents officer who manages the folder but can't
 * open Settings' Resources page (`drive-status.tsx`).
 */
export function drivePanelPath(panel: "drive" | "driveAccess" = "drive") {
  return folderWith(null, {
    [WEB_ADDRESS_PARAMS.documents.panel]: DOCKED_PANELS.documents[panel],
  });
}

/** The Documents tab of Settings' Resources page, or Drive's view on it. */
export function driveSettingsPath(view?: SettingsPageView): string {
  const query = new URLSearchParams({
    tab: "documents",
    ...(view ? { view } : {}),
  });
  return `${settingsPagePath(featurePage("resources"))}?${query}`;
}

/**
 * The Minutes folder, by today's Minutes view's address (`?type=minutes`),
 * which `placeFromAddress` stands in.
 */
export const MINUTES_PATH = `${PLACE_PATHS.resources}?${WEB_ADDRESS_PARAMS.documents.type}=${MINUTES_TYPE_PARAM_VALUE}`;

/** The one-shot mark that opens New minutes over the Minutes folder. */
export const NEW_MINUTES_INTENT = MINUTES_TYPE_PARAM_VALUE;

/**
 * New minutes over the Minutes folder (#7713):
 * `/documents?type=minutes&new=minutes`, where New's New minutes and
 * today's `/meetings?new=1` already point.
 */
export const NEW_MINUTES_PATH = newIntentPath(MINUTES_PATH, NEW_MINUTES_INTENT);
