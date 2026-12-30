import {
  MINUTES_ROOT_SERIES_KEY,
  DOCUMENT_FOLDER_PATH_SEPARATOR,
} from "@repo/validation";
import { isMinutesDocument } from "./document-library";
import {
  changedTime,
  documentChangedAt,
  resourceWhere,
  type ResourceDocumentRow,
  type ResourceFolderRow,
  type ResourceIndex,
  type ResourcePlace,
} from "./resources-browse";
import type { DocumentStarIds } from "./use-documents";

/**
 * What Resources' own page lists, worked out of plain rows with no React, so
 * the page draws it (`resources-view.ts`) and a device keeps the same names
 * (`kept-lists.ts`) by one rule.
 */

export type ResourcesIndex = ResourceIndex<
  ResourceFolderRow,
  ResourceDocumentRow
>;
export type ResourcesPlace = ResourcePlace<
  ResourceFolderRow,
  ResourceDocumentRow
>;

/** How many of a folder's files Resources shows before you open it. */
const GROUP_FILES_SHOWN = 3;

/** How many rows show over the folders, and how many folders, before Show all. */
export const FIRST_FILES_SHOWN = 8;
export const GROUPS_SHOWN = 12;

/** A file or a folder on its own row, away from the folder it is in. */
export type ResourcesTopRow =
  | { type: "folder"; place: ResourcesPlace; pinned: boolean }
  | {
      type: "file";
      doc: ResourceDocumentRow;
      where: string | null;
      pinned: boolean;
    };

/** A folder at the first level, with the last files that changed in it. */
type ResourcesGroup = {
  place: ResourcesPlace;
  pinned: boolean;
  /** `where` is the folder inside this one a file is in, if any. */
  files: { doc: ResourceDocumentRow; where: string | null }[];
  /** It holds more than these: how many in all, for the row that opens it. */
  all: number | null;
};

/**
 * The files on Resources' own page. First what is pinned (folders, then
 * files, each oldest pin first) and the files in no folder; then what you
 * starred; then each folder with the last files that changed anywhere in
 * it, a pinned folder before the rest.
 */
export type ResourcesTop = {
  /** Every file, less the Minutes folder's while that isn't among these. */
  count: number;
  first: ResourcesTopRow[];
  starred: ResourcesTopRow[];
  groups: ResourcesGroup[];
};

function pinTime(iso: string | null | undefined): number {
  const time = iso ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
}

const newestFirst = (a: ResourceDocumentRow, b: ResourceDocumentRow) =>
  (changedTime(documentChangedAt(b)) ?? 0) -
  (changedTime(documentChangedAt(a)) ?? 0);

function filesUnder(place: ResourcesPlace): ResourceDocumentRow[] {
  return [...place.files, ...place.folders.flatMap(filesUnder)];
}

/** Where a file is inside `place`: "2025 / Flyers", or null right in it. */
function whereIn(
  index: ResourcesIndex,
  place: ResourcesPlace,
  doc: ResourceDocumentRow,
): string | null {
  const where = resourceWhere(index, doc);
  const above = place.where + DOCUMENT_FOLDER_PATH_SEPARATOR;
  return where?.startsWith(above) ? where.slice(above.length) : null;
}

/**
 * `meetingsApart` while the page's last meeting is there to open the Minutes
 * folder with. Without one the folder is a folder like any other, so what is
 * in it can still be reached.
 */
export function resourcesTop(
  index: ResourcesIndex,
  stars: DocumentStarIds | null | undefined,
  { meetingsApart }: { meetingsApart: boolean },
): ResourcesTop {
  const apart = (place: ResourcesPlace) =>
    meetingsApart &&
    place.folder?.minutes_series_key === MINUTES_ROOT_SERIES_KEY;
  const minutes = index.folders.find(apart);
  const file = (doc: ResourceDocumentRow): ResourcesTopRow => ({
    type: "file",
    doc,
    where: resourceWhere(index, doc),
    pinned: !!doc.pinned_at,
  });
  const places = [...index.byKey.values()].filter((place) => place.folder);
  const byPin = (a?: string | null, b?: string | null) =>
    pinTime(a) - pinTime(b);

  const starredFolders = new Set(stars?.folder_ids ?? []);
  const starredFiles = new Set(stars?.document_ids ?? []);
  return {
    count: index.count - (minutes?.facts.files ?? 0),
    first: [
      // A pinned folder at the first level is the first of the folders
      // instead, with its files under it.
      ...places
        .filter(
          (place) => (place.parent || apart(place)) && place.folder?.pinned_at,
        )
        .sort((a, b) => byPin(a.folder?.pinned_at, b.folder?.pinned_at))
        .map((place): ResourcesTopRow => ({
          type: "folder",
          place,
          pinned: true,
        })),
      ...index.documents
        .filter((doc) => doc.pinned_at)
        .sort((a, b) => byPin(a.pinned_at, b.pinned_at))
        .map(file),
      ...index.files
        .filter((doc) => !doc.pinned_at)
        .sort(newestFirst)
        .map(file),
    ],
    starred: [
      ...places
        .filter(
          (place) => !place.folder?.pinned_at && starredFolders.has(place.key),
        )
        .map((place): ResourcesTopRow => ({
          type: "folder",
          place,
          pinned: false,
        })),
      ...index.documents
        .filter((doc) => !doc.pinned_at && starredFiles.has(doc.id))
        .map(file),
    ],
    groups: index.folders
      .filter((place) => !apart(place))
      .map((place): ResourcesGroup => {
        const known = filesUnder(place);
        const rest = known.filter((doc) => !doc.pinned_at).sort(newestFirst);
        // Every pinned file is known, whatever else isn't.
        const unpinned = place.facts.files - (known.length - rest.length);
        return {
          place,
          pinned: !!place.folder?.pinned_at,
          files: rest
            .slice(0, GROUP_FILES_SHOWN)
            .map((doc) => ({ doc, where: whereIn(index, place, doc) })),
          all: unpinned > GROUP_FILES_SHOWN ? place.facts.files : null,
        };
      })
      .sort(
        (a, b) =>
          Number(b.pinned) - Number(a.pinned) ||
          (a.pinned
            ? byPin(a.place.folder?.pinned_at, b.place.folder?.pinned_at)
            : 0),
      ),
  };
}

/** The minutes in the library whose meeting was last, posted or filed. */
export function newestMinutes(
  index: ResourcesIndex | null,
): (ResourceDocumentRow & { meeting_id: string }) | null {
  const heldAt = (doc: ResourceDocumentRow) =>
    changedTime(doc.minutes?.event_start_time ?? doc.created_at) ??
    Number.NEGATIVE_INFINITY;
  let newest: (ResourceDocumentRow & { meeting_id: string }) | null = null;
  for (const doc of index?.documents ?? []) {
    if (!isMinutesDocument(doc)) continue;
    if (!newest || heldAt(doc) > heldAt(newest)) newest = doc;
  }
  return newest;
}

/**
 * The files Resources' own page names, out of an answer that also holds every
 * meeting's minutes and every file with readers of its own. The ones that
 * follow their folder are there because the page names them, a star's
 * included; of the rest, only what the page draws, and the newest minutes.
 */
export function firstPageFiles(index: ResourcesIndex): ResourceDocumentRow[] {
  const top = resourcesTop(index, null, { meetingsApart: false });
  const drawn = new Set([
    newestMinutes(index)?.id,
    ...top.first.map((row) => (row.type === "file" ? row.doc.id : undefined)),
    ...top.groups.flatMap((group) => group.files.map(({ doc }) => doc.id)),
  ]);
  return index.documents.filter(
    (doc) =>
      drawn.has(doc.id) ||
      (doc.who_can_see == null &&
        doc.also_seen_by == null &&
        doc.meeting_id == null &&
        doc.event_id == null),
  );
}
