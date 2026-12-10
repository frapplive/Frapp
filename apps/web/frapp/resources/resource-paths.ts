import type { MinutesOpening } from "@repo/hooks";
import {
  WEB_ADDRESS_PARAMS,
  documentsFolderWebHref,
  eventWebHref,
  minutesEditorWebHref,
  minutesWebHref,
} from "@repo/validation";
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

/**
 * Where a press on minutes goes in the new look (3C10, #7302;
 * `minutesOpening`): posted minutes on their meeting's page, whose Summary
 * tab they open on (3B2), a draft in the one-page editor (3B6), and minutes
 * whose meeting is gone on today's page.
 */
export function minutesOpeningPath(opening: MinutesOpening): string {
  switch (opening.kind) {
    case "event":
      return eventWebHref(opening.eventId);
    case "editor":
      return minutesEditorWebHref(opening.meetingId);
    case "today":
      return minutesWebHref(opening.meetingId);
  }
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
 * Who can see and edit a folder, or who can see a file (3C9, #7301), by its
 * id, over the place it was opened from: the address today's page opens the
 * same thing at.
 */
export function accessPath(id: string, folder: string | null): string {
  return folderWith(folder, { [WEB_ADDRESS_PARAMS.documents.access]: id });
}

/**
 * Today's Documents page at `path`, marked to stay on today's app: what the
 * new look hands off to until its own step builds the job. Since 3C6 to
 * 3C11 only Drive's settings still go there (`drive-status.tsx`, #7505).
 */
export function todaysPage(path: string): string {
  const [pathname = PLACE_PATHS.resources, search = ""] = path.split("?");
  return currentAppAddress(pathname, search);
}
