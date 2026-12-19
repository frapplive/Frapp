"use client";

import { useMemo } from "react";
import type { components } from "@repo/api-sdk";
import { formatChangedDay } from "@repo/formatting";
import { CONTROL_WORDS, can } from "@repo/validation";
import { fileKind, type FileKind } from "./document-library";
import { fileMenu, type ResourceViewer } from "./resource-menu";
import {
  buildResourceIndex,
  documentChangedAt,
  FILE_KIND_WORD,
  prepareResourceSearch,
  RESOURCE_AUDIENCE_LIMITED,
  resourceAudienceLabel,
  resourceWhere,
  searchResources,
  type ResourceIndex,
  type ResourcePlace,
} from "./resources-browse";
import { changedLately, type ChangedLatelyRow } from "./resources-changed";
import {
  useDocumentAccessOptions,
  useDocumentFolders,
  useDocuments,
  type DocumentStarIds,
} from "./use-documents";
import { useMyPermissions, useViewerUserId } from "./use-user";

/**
 * Resources as both apps draw it (cutover 3C2 to 3C5, #6453; boards R4Docs,
 * R4Folder, R4Inside, R4Search, R4Menus, R4Empty, R4Phones to R4Phones3):
 * the library read once, its places, and what each part of the screen
 * lists, worked out here so web's page and the phone's screen draw one
 * thing in the same words and order.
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
export type ResourcesChangedRow = ChangedLatelyRow<ResourceDocumentRow>;

/** Every word Resources says, on web and on the phone. */
export const RESOURCES_WORDS = {
  documents: "Documents",
  backwork: "Backwork",
  views: "Resources views",
  /** Board R4Docs: the field says how much it searches. */
  searchAll: (count: number) =>
    `Search ${count.toLocaleString("en-US")} ${count === 1 ? "document" : "documents"}`,
  /** Board R4Folder. */
  searchIn: (place: string) => `Search in ${place}`,
  pinned: "Pinned",
  /** Your own stars, under Pinned: what the menu's Star keeps for you. */
  starred: "Starred",
  changedLately: "Changed lately",
  folders: "Folders",
  files: "Files",
  showAll: (count: number) => `Show all ${count.toLocaleString("en-US")}`,
  showFewer: "Show fewer",
  /** Board R4Search: "18 documents · Newest first". */
  resultCount: (count: number) =>
    `${count.toLocaleString("en-US")} ${count === 1 ? "document" : "documents"}`,
  newestFirst: "Newest first",
  /** A burst row's when: the board's "This month". */
  thisMonth: "This month",
  emptyFolder: "Nothing in this folder yet",
  loading: "Loading Resources",
  cantLoad: "Resources didn't load",
  /** A folder named in the address that this member doesn't have. */
  noSuchFolder: "This folder isn't here, or you can't see it",
  backToDocuments: "Back to Documents",
  /** Board R4Empty, for an officer. */
  noDocuments: "No documents yet",
  dayOneOfficer: "Each folder carries its own list of who can see and edit it.",
  /** Board R4Phones3, for a member: nothing is offered. */
  dayOneMember:
    "Officers put the chapter's files here. Minutes are filed here once a meeting is written up.",
  drive: "Google Drive",
  driveLine: "The chapter's folder, copied here and kept in step",
  connect: "Connect",
  computer: "Files from this computer",
  computerLine: "PDFs, images and Office files",
  upload: "Upload",
  frappFolder: "A folder made in Frapp",
  newFolder: "New folder",
  minutesLine: "Minutes written in Frapp are filed here, in a Minutes folder.",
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
  deleteFileLine: "It's gone for everyone who could see it. This can't be undone.",
  deleteFolder: (name: string) => `Delete the folder ${name}?`,
  deleteFolderLine:
    "Its files move to the top of Documents. This can't be undone.",
  deleted: "Deleted",
  cantDelete: "Couldn't delete it",
  details: "Details",
  detailsKind: "Kind",
  detailsWhere: "Folder",
  detailsChanged: "Changed",
  detailsAdded: "Added",
  detailsWho: "Who can see",
  detailsFrom: "From",
  fromDrive: "Google Drive",
  fromUpload: "Uploaded to Frapp",
  top: "Top of Documents",
  close: "Close",
  /** The Drive mark after a synced file's title, for a screen reader. */
  fromDriveMark: "From Google Drive",
  /** The file viewer (3C7, #7299; boards R4File, R4FileWide). */
  noSuchFile: "This file isn't here, or you can't see it",
  loadingFile: "Loading the file",
  cantShowFile: "The file didn't load",
  fileDidntArrive: "Check your connection and try again, or download the file",
  /** The phone's viewer, for a PDF too large to draw there (#7300). */
  tooLargeToPreview: "This file is too large to preview here. Save or share it to open it.",
  cantPreview: (label: string) =>
    label === "File" ? "This file can't be previewed yet" : `${label}s can't be previewed yet`,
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

/** How many Changed lately rows show before Show all (R4Docs draws three). */
export const CHANGED_LATELY_SHOWN = 3;

/** How many search results show before Show all (R4Search draws seven). */
export const SEARCH_SHOWN = 7;

/** A file's meta line: its kind, then where it lives ("Sheet · Committees"). */
export function resourceFileMeta(kind: FileKind, where: string | null): string {
  return where ? `${FILE_KIND_WORD[kind]} · ${where}` : FILE_KIND_WORD[kind];
}

/** A Changed lately row's when: a burst is "This month", a file its day. */
export function changedRowWhen(row: ResourcesChangedRow, now: Date): string {
  if (row.type === "burst") return RESOURCES_WORDS.thisMonth;
  return formatChangedDay(row.changedAt, now) ?? "";
}

/** One pinned thing at the top (R4Docs' Pinned): a folder or a file. */
export type ResourcesPinnedRow =
  | { type: "folder"; place: ResourcesPlace }
  | { type: "file"; doc: ResourceDocumentRow; where: string | null };

/**
 * What the top of Documents lists (R4Docs): what is pinned, folders first
 * then files, each oldest pin first; what you starred, folders first, that
 * isn't pinned already; what changed lately; the first level's folders; and
 * the files that sit at the top.
 */
export type ResourcesTop = {
  pinned: ResourcesPinnedRow[];
  starred: ResourcesPinnedRow[];
  changed: ResourcesChangedRow[];
  folders: ResourcesPlace[];
  files: ResourceDocumentRow[];
};

function pinTime(iso: string | null | undefined): number {
  const time = iso ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
}

export function resourcesTop(
  index: ResourcesIndex,
  now: Date,
  stars?: DocumentStarIds | null,
): ResourcesTop {
  const pinnedFolders = [...index.byKey.values()]
    .filter((place) => !!place.folder?.pinned_at)
    .sort((a, b) => pinTime(a.folder?.pinned_at) - pinTime(b.folder?.pinned_at))
    .map((place): ResourcesPinnedRow => ({ type: "folder", place }));
  const pinnedFiles = index.documents
    .filter((doc) => !!doc.pinned_at)
    .sort((a, b) => pinTime(a.pinned_at) - pinTime(b.pinned_at))
    .map(
      (doc): ResourcesPinnedRow => ({
        type: "file",
        doc,
        where: resourceWhere(index, doc),
      }),
    );
  const starredFolders = new Set(stars?.folder_ids ?? []);
  const starredFiles = new Set(stars?.document_ids ?? []);
  const starred = [
    ...[...index.byKey.values()]
      .filter(
        (place) =>
          !!place.folder &&
          !place.folder.pinned_at &&
          starredFolders.has(place.folder.id),
      )
      .map((place): ResourcesPinnedRow => ({ type: "folder", place })),
    ...index.documents
      .filter((doc) => !doc.pinned_at && starredFiles.has(doc.id))
      .map(
        (doc): ResourcesPinnedRow => ({
          type: "file",
          doc,
          where: resourceWhere(index, doc),
        }),
      ),
  ];
  return {
    pinned: [...pinnedFolders, ...pinnedFiles],
    starred,
    changed: changedLately(index, { now }),
    folders: index.folders,
    files: index.files,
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

/** What a member may do on day one, the rows R4Empty offers. */
export type ResourcesDayOne = {
  /** Connect the chapter's Google Drive folder: `chapter_docs:manage`. */
  drive: boolean;
  /** Upload files: `chapter_docs:upload`, or manage. */
  upload: boolean;
  /** Make a folder at the top: `chapter_docs:manage`. */
  folder: boolean;
};

export function resourcesDayOne(viewer: ResourceViewer): ResourcesDayOne {
  return {
    drive: viewer.manages,
    upload: viewer.uploads || viewer.manages,
    folder: viewer.manages,
  };
}

/** Whether any day-one row is offered: an officer's R4Empty, not a member's. */
export function offersDayOne(dayOne: ResourcesDayOne): boolean {
  return dayOne.drive || dayOne.upload || dayOne.folder;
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
export function useResourcesData(options?: { enabled?: boolean }): ResourcesData {
  const enabled = options?.enabled ?? true;
  const documents = useDocuments({ minutes: true, enabled });
  const folders = useDocumentFolders({ enabled });
  const permissions = useMyPermissions({ enabled }).data?.permissions as
    | string[]
    | undefined;
  const userId = useViewerUserId();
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
    () => ({ userId, manages, uploads }),
    [userId, manages, uploads],
  );
  const audience = useMemo(
    () => (whoCanSee: readonly string[] | null | undefined) =>
      resourceAudienceLabel(whoCanSee, accessOptions),
    [accessOptions],
  );

  const failed =
    !index && (documents.isError || folders.isError) && enabled;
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
  return useMemo(
    () => (index ? prepareResourceSearch(index) : null),
    [index],
  );
}

/** A file's row in a folder or at the top: its kind and when it changed. */
export function resourceFileRowMeta(
  kind: FileKind,
  changedAt: string,
  now: Date,
): string {
  const day = formatChangedDay(changedAt, now);
  return day ? `${FILE_KIND_WORD[kind]} · ${day}` : FILE_KIND_WORD[kind];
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
  return doc.folder ? (index.byFolderName.get(doc.folder)?.folder ?? null) : null;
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
export function renamedFolderName(place: ResourcesPlace, label: string): string {
  const name = place.folder?.name ?? label;
  return name.endsWith(place.label)
    ? name.slice(0, name.length - place.label.length) + label
    : label;
}

/**
 * Who sees a file. A member must pass its folder's list and its own
 * (`chapter-docs.md` § Who can see), so one list is named as it reads, and
 * two lists, or a folder this member can't see, say "Limited" rather than
 * name people the other list may leave out.
 */
function fileAudience(
  doc: ResourceDocumentRow,
  folder: ResourceFolderRow | null,
  audience: (whoCanSee: readonly string[] | null | undefined) => string,
): string {
  if (doc.folder && !folder) return RESOURCE_AUDIENCE_LIMITED;
  const own = doc.who_can_see ?? null;
  const folders = folder?.who_can_see ?? null;
  if (own !== null && folders !== null) return RESOURCE_AUDIENCE_LIMITED;
  return audience(own ?? folders);
}

/** One line of a file's Details: what it says, and its answer. */
export type ResourceDetail = { label: string; value: string };

/**
 * A file's Details (no board; drawn as Google Drive's, Dropbox's and
 * Notion's details read): its kind, where it lives, when it changed and was
 * added, where it came from, and who sees it.
 */
export function resourceDetails(
  doc: ResourceDocumentRow,
  index: ResourcesIndex,
  {
    now,
    audience,
  }: {
    now: Date;
    audience: (whoCanSee: readonly string[] | null | undefined) => string;
  },
): ResourceDetail[] {
  const folder = menuFolderOf(index, doc);
  const changed = formatChangedDay(documentChangedAt(doc), now);
  const added = formatChangedDay(doc.created_at, now);
  const lines: ResourceDetail[] = [
    { label: RESOURCES_WORDS.detailsKind, value: FILE_KIND_WORD[fileKind(doc)] },
    {
      label: RESOURCES_WORDS.detailsWhere,
      value: resourceWhere(index, doc) ?? RESOURCES_WORDS.top,
    },
  ];
  if (changed) lines.push({ label: RESOURCES_WORDS.detailsChanged, value: changed });
  if (added) lines.push({ label: RESOURCES_WORDS.detailsAdded, value: added });
  lines.push({
    label: RESOURCES_WORDS.detailsFrom,
    value: doc.drive_file_id ? RESOURCES_WORDS.fromDrive : RESOURCES_WORDS.fromUpload,
  });
  lines.push({
    label: RESOURCES_WORDS.detailsWho,
    value: fileAudience(doc, folder, audience),
  });
  return lines;
}

/**
 * Find's Documents group (3C4, #7296), for web's search dialog and the
 * phone's Search screen: the files that match `query`, newest change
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
