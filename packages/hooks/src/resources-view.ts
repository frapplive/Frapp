"use client";

import { useMemo } from "react";
import type { components } from "@repo/api-sdk";
import {
  CONTROL_WORDS,
  DOCUMENT_FOLDER_PATH_SEPARATOR,
  MINUTES_ROOT_SERIES_KEY,
  can,
} from "@repo/validation";
import { useChatOnly } from "./chapter-gates";
import { fileMenu, type ResourceViewer } from "./resource-menu";
import {
  buildResourceIndex,
  changedTime,
  documentChangedAt,
  prepareResourceSearch,
  RESOURCE_AUDIENCE_LIMITED,
  resourceAudienceLabel,
  resourceWhere,
  searchResources,
  type ResourceIndex,
  type ResourcePlace,
} from "./resources-browse";
import {
  useDocumentAccessOptions,
  useDocumentFolders,
  useDocuments,
  type DocumentStarIds,
} from "./use-documents";
import { useMyPermissions, useViewerUserId } from "./use-user";

/**
 * Resources as both apps draw it: one page of the last meeting, the classes
 * and the files by folder (Paul, 2026-12-26), with a page inside each. The
 * library is read once, and its places and what each part lists are worked
 * out here, so web's page and the phone's screen draw one thing in the same
 * words and order.
 *
 * The library is read whole (`useDocuments({ minutes: true })` and the
 * folder list) and kept as places by `buildResourceIndex`; 3C1 timed that
 * read and the rules over the real chapter's 4,172 documents in 642
 * folders (numbers on #6453). Stepping into a folder, a search and Find's
 * Documents group read the same index, so none of them asks the server
 * again.
 */

export type ResourceFolderRow = components["schemas"]["DocumentFolderDto"];
export type ResourceDocumentRow = components["schemas"]["ChapterDocumentDto"];

export type ResourcesIndex = ResourceIndex<
  ResourceFolderRow,
  ResourceDocumentRow
>;
export type ResourcesPlace = ResourcePlace<
  ResourceFolderRow,
  ResourceDocumentRow
>;

/** Every word Resources says, on web and on the phone. */
export const RESOURCES_WORDS = {
  /** What the page is called, and the way back to it from inside. */
  resources: "Resources",
  backwork: "Backwork",
  allClasses: "All classes",
  search: "Search",
  searchIn: (place: string) => `Search in ${place}`,
  searchClass: (code: string) => `Search ${code}`,
  /** Your own stars: what the menu's Star keeps for you. */
  starred: "Starred",
  files: "Files",
  showAll: (count: number) => `Show all ${count.toLocaleString("en-US")}`,
  showAllFolders: (count: number) =>
    `Show all ${count.toLocaleString("en-US")} folders`,
  /** The mark on what is pinned for the chapter, for a screen reader. */
  pinnedMark: "Pinned",
  loading: "Loading Resources",
  cantLoad: "Resources didn't load",
  /** A folder named in the address that this member doesn't have. */
  noSuchFolder: "This folder isn't here, or you can't see it",
  backToResources: "Back to Resources",
  upload: "Upload",
  newFolder: "New folder",
  /** The menu's answers. */
  linkCopied: "Link copied",
  copyFailed: "Couldn't copy the link",
  cantOpen: "Couldn't open the file",
  cantDownload: "Couldn't download the file",
  pinnedDone: "Pinned for the chapter",
  unpinned: "Unpinned",
  cantPin: "Couldn't change the pin",
  cantStar: "Couldn't change the star",
  rename: "Rename",
  renameFile: "Rename file",
  renameFolder: "Rename folder",
  name: "Name",
  save: "Save",
  cancel: "Cancel",
  renamed: "Renamed",
  cantRename: "Couldn't rename it",
  delete: "Delete",
  deleteFile: (title: string) => `Delete ${title}?`,
  deleteFileLine:
    "It's gone for everyone who could see it. This can't be undone.",
  deleteFolder: (name: string) => `Delete the folder ${name}?`,
  deleteFolderLine:
    "Its files move to the top of Resources. This can't be undone.",
  deleted: "Deleted",
  cantDelete: "Couldn't delete it",
  details: "Details",
  loadingDetails: "Loading the details",
  detailsEvent: "Event",
  detailsWhere: "Folder",
  detailsAddedBy: "Added by",
  detailsChanged: "Changed",
  detailsAdded: "Added",
  detailsWho: "Who can see",
  detailsFrom: "From",
  fromDrive: "Google Drive",
  top: "Top of Resources",
  close: "Close",
  /** Under an open file's name on the phone: "PDF in Bylaws". */
  fileIn: (kind: string, place: string, fromDrive = false) =>
    `${kind} in ${place}${fromDrive ? ", from Google Drive" : ""}`,
  /** The Drive mark after a synced file's title, for a screen reader. */
  fromDriveMark: "From Google Drive",
  /** The file viewer (3C7, #7299; boards R4File, R4FileWide). */
  noSuchFile: "This file isn't here, or you can't see it",
  loadingFile: "Loading the file",
  cantShowFile: "The file didn't load",
  fileDidntArrive: "Check your connection and try again, or download the file",
  /** The phone's viewer, for a PDF too large to draw there (#7300). */
  tooLargeToPreview:
    "This file is too large to preview here. Save or share it to open it.",
  cantPreview: (label: string) =>
    label === "File"
      ? "This file can't be previewed yet"
      : `${label}s can't be previewed yet`,
  downloadToOpen: "Download it to open it on your device",
  /** The floating control over the file. */
  fileControls: "Page and zoom",
  pageOf: (page: number, pages: number) =>
    `Page ${page.toLocaleString("en-US")} of ${pages.toLocaleString("en-US")}`,
  pageAlt: (title: string, page: number, pages: number) =>
    pages > 1 ? `${title}, page ${page} of ${pages}` : title,
  zoomOut: CONTROL_WORDS.zoomOut,
  zoomIn: CONTROL_WORDS.zoomIn,
  /** The zoom at fit to width; pressing it goes back there. */
  fit: "Fit",
  backToFit: "Back to fit",
  fitWidth: "Fit to width",
  fullWidth: "Use the full width",
  leaveFullWidth: "Leave full width",
  /** New folder (3C6, #7298): one field, at the top or inside a folder. */
  newFolderIn: (place: string) => `New folder in ${place}`,
  folderMade: "Folder made",
  cantMakeFolder: "Couldn't make the folder",
  /** Move (3C6): a searchable folder list; picking one moves. */
  moveTo: "Move to",
  moveMany: (count: number) =>
    `Move ${count.toLocaleString("en-US")} ${count === 1 ? "file" : "files"}`,
  searchFolders: "Search folders",
  noFolderMatches: "No folder matches",
  nowhereToMove: "There's nowhere else you can put this",
  moved: (to: string) => `Moved to ${to}`,
  cantMove: "Couldn't move it",
  /** Select mode on a folder's files, for a Move of several. */
  select: "Select",
  selected: (count: number) => `${count.toLocaleString("en-US")} selected`,
  selectFile: (title: string) => `Select ${title}`,
  doneSelecting: "Done",
  /** Who can see and edit (3C9, #7301). */
  backTo: (place: string) => place,
} as const;

/** How many of a folder's files Resources shows before you open it. */
const GROUP_FILES_SHOWN = 3;

/** How many rows show over the folders, and how many folders, before Show all. */
export const FIRST_FILES_SHOWN = 8;
export const GROUPS_SHOWN = 12;

/** How many search results show before Show all. */
export const SEARCH_SHOWN = 7;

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
    count: index.documents.length - (minutes?.facts.files ?? 0),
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
        const rest = filesUnder(place)
          .filter((doc) => !doc.pinned_at)
          .sort(newestFirst);
        return {
          place,
          pinned: !!place.folder?.pinned_at,
          files: rest
            .slice(0, GROUP_FILES_SHOWN)
            .map((doc) => ({ doc, where: whereIn(index, place, doc) })),
          all: rest.length > GROUP_FILES_SHOWN ? place.facts.files : null,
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

/**
 * The place an address names (`?folder=`): a place's key (a folder's id, or
 * `gap:<id>` for the "…" row), or, for a link from before the new look, a
 * folder's full name as today's page wrote it. Null when it names nothing
 * this member has; `undefined` when the address names no folder at all, or
 * today's No folder.
 */
export function placeFromParam(
  index: ResourcesIndex,
  value: string | null | undefined,
): ResourcesPlace | null | undefined {
  // Today's No folder (`?folder=+`, a space) is the top here, where the
  // files in no folder are listed.
  if (value === null || value === undefined || value.trim() === "") {
    return undefined;
  }
  // The Drive's skipped wrapper is the top itself.
  const wrapper = index.wrapper;
  if (wrapper && (value === wrapper.id || value === wrapper.name)) {
    return undefined;
  }
  return index.byKey.get(value) ?? index.byFolderName.get(value) ?? null;
}

/** Nothing in the library, and no folder: Resources' day one (R4Empty). */
export function isResourcesDayOne(index: ResourcesIndex): boolean {
  return index.documents.length === 0 && index.byKey.size === 0;
}

/** Whether a member may add files to an open folder: Can edit there. */
export function mayUploadHere(
  place: ResourcesPlace,
  viewer: ResourceViewer,
): boolean {
  return place.folder?.my_can_add === true && !viewer.readOnly;
}

export type ResourcesData = {
  /** The library as places, once both lists are in. */
  index: ResourcesIndex | null;
  /** The member's folder rows, for the menus' Move rule (`fileMenu`). */
  folderRows: readonly ResourceFolderRow[] | null;
  viewer: ResourceViewer;
  /** Who sees a folder, in a word or two ("Actives", "Everyone in the chapter"). */
  audience: (whoCanSee: readonly string[] | null | undefined) => string;
  loading: boolean;
  failed: boolean;
  /** What failed, for the error card's words. */
  error: unknown;
  retrying: boolean;
  retry: () => void;
};

/**
 * The library, read once for the whole screen (and for Find's Documents
 * group): the documents with their minutes rows, the folders, who the
 * viewer is, and the chapter's tiers to name who sees a folder. The tiers
 * are read only by someone who may add a file somewhere or manages
 * documents, which is who the API answers; without them a folder that not
 * everyone sees says "Limited" (`resourceAudienceLabel`).
 */
export function useResourcesData(options?: {
  enabled?: boolean;
}): ResourcesData {
  const enabled = options?.enabled ?? true;
  const documents = useDocuments({ minutes: true, enabled });
  const folders = useDocumentFolders({ enabled });
  const permissions = useMyPermissions({ enabled }).data?.permissions as
    string[] | undefined;
  const userId = useViewerUserId();
  const readOnly = useChatOnly();
  const manages = can("chapter_docs:manage", permissions);
  const uploads = can("chapter_docs:upload", permissions);
  // The tiers are read only by someone the API answers: who may add a file
  // somewhere, or manages documents (`accessOptions` refuses anyone else).
  const mayReadTiers =
    manages ||
    uploads ||
    (folders.data ?? []).some((folder) => folder.my_can_add);
  const access = useDocumentAccessOptions({ enabled: enabled && mayReadTiers });
  const accessOptions = access.data?.options;

  const index = useMemo(
    () =>
      documents.data && folders.data
        ? buildResourceIndex(folders.data, documents.data)
        : null,
    [documents.data, folders.data],
  );
  const viewer = useMemo<ResourceViewer>(
    () => ({ userId, manages, uploads, readOnly }),
    [userId, manages, uploads, readOnly],
  );
  const audience = useMemo(
    () => (whoCanSee: readonly string[] | null | undefined) =>
      resourceAudienceLabel(whoCanSee, accessOptions),
    [accessOptions],
  );

  const failed = !index && (documents.isError || folders.isError) && enabled;
  return {
    index,
    folderRows: folders.data ?? null,
    viewer,
    audience,
    loading: enabled && !index && !failed,
    failed,
    error: documents.error ?? folders.error ?? undefined,
    retrying: documents.isFetching || folders.isFetching,
    retry: () => {
      if (documents.isError) void documents.refetch();
      if (folders.isError) void folders.refetch();
    },
  };
}

/**
 * The library's words, normalised once per library, so a keystroke in
 * Resources' field or in Find only matches.
 */
export function useResourceSearchLibrary(index: ResourcesIndex | null) {
  return useMemo(() => (index ? prepareResourceSearch(index) : null), [index]);
}

/**
 * Who sees a place, in a word or two, as its row at the first level and its
 * header inside it say it: its folder's list, or for the "…" row, which is
 * no folder, "Limited" only when everything in it is.
 */
export function placeAudience(
  place: ResourcesPlace,
  audience: (whoCanSee: readonly string[] | null | undefined) => string,
): string | null {
  if (place.folder) return audience(place.folder.who_can_see);
  return place.facts.limited ? RESOURCE_AUDIENCE_LIMITED : null;
}

/** The folder row a document's menu reads its level from, or null at the top. */
export function menuFolderOf(
  index: ResourcesIndex,
  doc: { folder?: string | null },
): ResourceFolderRow | null {
  return doc.folder
    ? (index.byFolderName.get(doc.folder)?.folder ?? null)
    : null;
}

/**
 * The files in a place this member may Move (3C6, #7298): what a folder's
 * Select offers, on web and the phone alike.
 */
export function movableFiles(
  place: ResourcesPlace,
  data: Pick<ResourcesData, "index" | "folderRows" | "viewer">,
): ResourceDocumentRow[] {
  const index = data.index;
  if (!index) return [];
  return place.files.filter((doc) =>
    fileMenu(doc, {
      folder: menuFolderOf(index, doc),
      folders: data.folderRows,
      viewer: data.viewer,
    }).some((row) => row.action === "move"),
  );
}

/**
 * A folder's full name after renaming it to `label`: the path above it
 * stays, only its own part changes ("Committees / Risk" renamed "Safety" is
 * "Committees / Safety"), since folders are one list named by path
 * (`chapter-docs.md` § Structure).
 */
export function renamedFolderName(
  place: ResourcesPlace,
  label: string,
): string {
  const name = place.folder?.name ?? label;
  return name.endsWith(place.label)
    ? name.slice(0, name.length - place.label.length) + label
    : label;
}

/**
 * Find's Documents group (3C4, #7296), for web's search dialog and the
 * phone's bar: the files that match `query`, newest change
 * first, from the library Resources reads. Nothing is read until `enabled`
 * (Find has its three letters and the member has Resources). `loading`
 * holds while the first read is out and `failed` once it failed, so Find
 * says it is searching, or that the files didn't load, rather than calling
 * a miss.
 */
export function useFindDocuments(
  query: string,
  enabled: boolean,
): {
  documents: ReturnType<typeof searchResources> | undefined;
  loading: boolean;
  /** The library didn't load: Find says so, never a miss. */
  failed: boolean;
  error: unknown;
  retrying: boolean;
  retry: () => void;
} {
  const resources = useResourcesData({ enabled });
  const library = useResourceSearchLibrary(resources.index);
  const documents = useMemo(
    () =>
      enabled && resources.index && library
        ? searchResources(resources.index, library, query)
        : undefined,
    [enabled, resources.index, library, query],
  );
  return {
    documents,
    loading: enabled && resources.loading,
    failed: enabled && resources.failed,
    error: resources.error,
    retrying: resources.retrying,
    retry: resources.retry,
  };
}
