"use client";

import { useMemo } from "react";
import { CONTROL_WORDS, can } from "@repo/validation";
import { useChatOnly } from "./chapter-gates";
import {
  fileMenu,
  RESOURCE_MENU_LABELS,
  type ResourceViewer,
} from "./resource-menu";
import {
  buildResourceIndex,
  byName,
  prepareResourceSearch,
  RESOURCE_AUDIENCE_LIMITED,
  resourceAudienceLabel,
  searchResources,
  type ResourceDocumentRow,
  type ResourceFolderRow,
} from "./resources-browse";
import type { LibraryDocument } from "./document-library";
import { isSettledRefusal, type HeldRowFailure } from "./held-row";
import { stillDocuments } from "./kept-lists";
import {
  FIRST_FILES_SHOWN,
  GROUPS_SHOWN,
  resourcesTop,
  type ResourcesIndex,
  type ResourcesPlace,
  type ResourcesTop,
  type ResourcesTopRow,
} from "./resources-top";
import { useStillList } from "./still-list";
import { useKeptShell } from "./kept-shell";
import { useShellLook } from "./shell-look";
import {
  useDocument,
  useDocumentAccessOptions,
  useDocumentStars,
  useDocuments,
  useDocumentsSummary,
  useHeldDocument,
} from "./use-documents";
import { useMyPermissions, useViewerUserId } from "./use-user";

/**
 * Resources as both apps draw it: one page of the last meeting, the classes
 * and the files by folder (Paul, 2026-12-26), with a page inside each. The
 * library is read once, and its places and what each part lists are worked
 * out here, so web's page and the phone's screen draw one thing in the same
 * words and order.
 *
 * It opens on a summary (`useDocumentsSummary`, #7680): every folder with
 * what it holds, and only the files the page names, kept as places by
 * `buildResourceIndex`. A folder's files are read when it is opened
 * (`usePlaceFiles`), a file that isn't among these by its own read
 * (`useResourceFile`), and the whole library only to search it
 * (`useResourceSearchLibrary`): a real chapter's is 4,172 files.
 */

export type { ResourceDocumentRow, ResourceFolderRow };
export {
  FIRST_FILES_SHOWN,
  GROUPS_SHOWN,
  resourcesTop,
  type ResourcesIndex,
  type ResourcesPlace,
  type ResourcesTop,
  type ResourcesTopRow,
};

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
  cantLoadFiles: "The files didn't load",
  /** A folder named in the address that this member doesn't have. */
  noSuchFolder: "This folder isn't here, or you can't see it",
  backToResources: "Back to Resources",
  upload: "Upload",
  /** The plus beside Files, and what it lists. */
  addFiles: "Add files",
  uploadFiles: "Upload files",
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
  /** Asked before Google Drive, which would only turn them away. */
  linkGoogleFirst: "Link a Google account to open this in Drive",
  linkGoogle: "Link Google",
  notNow: "Not now",
  details: "Details",
  loadingDetails: "Loading the details",
  detailsEvent: "Event",
  detailsWhere: "Folder",
  detailsAddedBy: "Added by",
  detailsChanged: "Changed",
  detailsAdded: "Added",
  detailsWho: RESOURCE_MENU_LABELS.access,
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
  fileDidntArrive: "Check your connection and try again",
  /** The phone's viewer, for a PDF too large to draw there (#7300). */
  tooLargeToPreview:
    "This file is too large to preview here. Save or share it to open it.",
  cantPreview: (label: string) =>
    label === "File"
      ? "This file can't be previewed"
      : `${label}s can't be previewed`,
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
  /** Permissions (3C9, #7301). */
  backTo: (place: string) => place,
} as const;

/** How many search results show before Show all. */
export const SEARCH_SHOWN = 7;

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

/**
 * What Resources' own page lists of the files. While the library is out
 * (`still`), the member's kept stars stand for the live ones, and
 * `starredComing` counts the starred things whose names weren't kept: bars
 * hold their rows, so nothing under them moves.
 */
export function useResourcesTop(
  index: ResourcesIndex,
  { still, meetingsApart }: { still: boolean; meetingsApart: boolean },
): ResourcesTop & { starredComing: number } {
  const read = useDocumentStars();
  const kept = useStillList(read, useKeptShell()?.stars).still;
  const stars = read.data ?? kept;
  return useMemo(() => {
    const named = new Set(index.documents.map((doc) => doc.id));
    return {
      ...resourcesTop(index, stars, { meetingsApart }),
      starredComing: still
        ? (stars?.folder_ids ?? []).filter((id) => !index.byKey.has(id))
            .length +
          (stars?.document_ids ?? []).filter((id) => !named.has(id)).length
        : 0,
    };
  }, [index, stars, still, meetingsApart]);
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
  /**
   * The names this device kept, while the library is out: what Resources' own
   * page draws until then, and nothing else does.
   */
  still: ResourcesIndex | null;
  /** The read failed with those names still up: said as an error toast. */
  unread: HeldRowFailure | null;
  /** Those names may be all there is for a while (`useStillList`). */
  stuck: boolean;
  /** The member's folder rows, for the menus' Move rule (`fileMenu`). */
  folderRows: readonly ResourceFolderRow[] | null;
  viewer: ResourceViewer;
  /**
   * The viewer the page's own buttons are drawn for: by what this device
   * kept while the names are too, so Upload never lands beside a drawn page.
   * What each opens asks the server.
   */
  buttonsFor: ResourceViewer;
  /** Who opens the connected Drive folder there follows who sees it here. */
  driveFollows: boolean;
  /** The viewer needs a Google account before that opens anything for them. */
  linkGoogle: boolean;
  /** Who sees a folder, in a word or two ("Actives", "Everyone in the chapter"). */
  audience: (whoCanSee: readonly string[] | null | undefined) => string;
  loading: boolean;
  failed: boolean;
  /** What failed, for the error card's words. */
  error: unknown;
  /** Reading it again, a change just made here included. */
  retrying: boolean;
  retry: () => void;
};

/**
 * What Resources opens with, read once for the whole screen: the folders,
 * the files its first page names with every minutes row, who the viewer is, and the chapter's tiers to name who sees a folder. The tiers
 * are read only by someone who may add a file somewhere or manages
 * documents, which is who the API answers; without them a folder that not
 * everyone sees says "Limited" (`resourceAudienceLabel`).
 */
export function useResourcesData(options?: {
  enabled?: boolean;
}): ResourcesData {
  const enabled = options?.enabled ?? true;
  const summary = useDocumentsSummary({ enabled });
  const folders = summary.data?.folders;
  const permissions = useMyPermissions({ enabled }).data?.permissions as
    string[] | undefined;
  const userId = useViewerUserId();
  const readOnly = useChatOnly();
  const manages = can("chapter_docs:manage", permissions);
  const uploads = can("chapter_docs:upload", permissions);
  // The tiers are read only by someone the API answers: who may add a file
  // somewhere, or manages documents (`accessOptions` refuses anyone else).
  const mayReadTiers =
    manages || uploads || (folders ?? []).some((folder) => folder.my_can_add);
  const access = useDocumentAccessOptions({ enabled: enabled && mayReadTiers });
  const accessOptions = access.data?.options;

  const index = useMemo(
    () =>
      summary.data
        ? buildResourceIndex(summary.data.folders, summary.data.documents)
        : null,
    [summary.data],
  );
  const {
    still: keptRows,
    unread,
    stuck,
  } = useStillList(summary, useKeptShell()?.documents);
  const still = useMemo(() => {
    if (!enabled || !keptRows) return null;
    const { folders, documents } = stillDocuments(keptRows);
    const kept = buildResourceIndex(folders, documents);
    // Nothing was there last time: whether anything is now is for the read.
    return isResourcesDayOne(kept) ? null : kept;
  }, [enabled, keptRows]);
  const drawsStill = still !== null;
  const viewer = useMemo<ResourceViewer>(
    () => ({ userId, manages, uploads, readOnly, still: drawsStill }),
    [userId, manages, uploads, readOnly, drawsStill],
  );
  const look = useShellLook().access;
  const buttonsFor = useMemo<ResourceViewer>(() => {
    if (!drawsStill) return viewer;
    const held = look.permissions as string[] | undefined;
    return {
      ...viewer,
      manages: can("chapter_docs:manage", held),
      uploads: can("chapter_docs:upload", held),
    };
  }, [drawsStill, viewer, look.permissions]);
  const audience = useMemo(
    () => (whoCanSee: readonly string[] | null | undefined) =>
      resourceAudienceLabel(whoCanSee, accessOptions),
    [accessOptions],
  );

  const failed = !index && summary.isError && enabled;
  return {
    index,
    still,
    unread: still ? unread : null,
    stuck: still !== null && stuck,
    folderRows: folders ?? null,
    viewer,
    buttonsFor,
    driveFollows: summary.data?.drive_follows ?? false,
    linkGoogle: summary.data?.link_google ?? false,
    audience,
    loading: enabled && !index && !failed,
    failed,
    error: summary.error ?? undefined,
    retrying: summary.isFetching,
    retry: () => {
      if (summary.isError) void summary.refetch();
    },
  };
}

/** A read that failed with nothing to show, and the way to ask again. */
export type ResourcesFailure = Pick<
  ResourcesData,
  "error" | "retrying" | "retry"
>;

function failureOf(read: {
  error: unknown;
  isFetching: boolean;
  refetch: () => unknown;
}): ResourcesFailure {
  return {
    error: read.error,
    retrying: read.isFetching,
    retry: () => void read.refetch(),
  };
}

export type PlaceFiles = {
  place: ResourcesPlace | null | undefined;
  waiting: number;
  failed: ResourcesFailure | null;
};

/**
 * An open folder with all of its files. `place` is the one given until they
 * are in, so its name, its path and the folders inside it show at once;
 * `waiting` is how many files are still to come.
 */
export function usePlaceFiles(
  place: ResourcesPlace | null | undefined,
): PlaceFiles {
  const reads = !!place?.folder && !place.whole;
  const read = useDocuments({
    folder: place?.folder?.name,
    minutes: true,
    enabled: reads,
  });
  const files = reads ? read.data : undefined;
  const filled = useMemo(
    () =>
      place && files ? { ...place, files: byName(files), whole: true } : place,
    [place, files],
  );
  return {
    place: filled,
    waiting: reads && !files && !read.isError ? (place.folder?.files ?? 0) : 0,
    failed: reads && !files && read.isError ? failureOf(read) : null,
  };
}

/**
 * One file by its id, wherever it is: among the ones Resources opened with,
 * in a list that was read since, or by its own read. `opening` is for its own
 * page, which reads it whatever a list says and draws what it read; anything
 * else asks only when no list has it, and a list is what it draws first, since
 * a read made earlier for the page may be older.
 *
 * A meeting's minutes are never drawn from their own read, since the way on
 * to them needs the library. A refusal (deleted, or not theirs any more)
 * drops the file, and any other failure keeps what there is.
 */
export function useResourceFile(
  id: string,
  index: ResourcesIndex | null,
  { opening = false }: { opening?: boolean } = {},
): {
  doc: ResourceDocumentRow | null;
  waiting: boolean;
  failed: ResourcesFailure | null;
} {
  const listed = index?.documents.find((row) => row.id === id) ?? null;
  const held = useHeldDocument(listed ? "" : id);
  const own = useDocument(id, {
    enabled: !!id && !listed && (opening || (!!index && !held)),
  });
  const refused = own.isError && isSettledRefusal(own.error);
  const found = refused
    ? undefined
    : opening
      ? (own.data ?? held)
      : (held ?? own.data);
  const doc = listed ?? (found && found.meeting_id === null ? found : null);
  return {
    doc,
    waiting: !doc && own.isLoading,
    failed: !doc && own.isError && !refused ? failureOf(own) : null,
  };
}

/** The whole library, `null` until it is read. */
export type ResourceSearchLibrary = {
  library: LibraryDocument<ResourceDocumentRow>[] | null;
  failed: ResourcesFailure | null;
};

/**
 * Every file, for a search, which matches names, folders and near misses at
 * once: read once `enabled`, its words normalised once per library, so a
 * keystroke only matches.
 */
export function useResourceSearchLibrary({
  enabled,
}: {
  enabled: boolean;
}): ResourceSearchLibrary {
  const every = useDocuments({ minutes: true, enabled });
  const documents = enabled ? (every.data ?? null) : null;
  return {
    library: useMemo(
      () => (documents ? prepareResourceSearch(documents) : null),
      [documents],
    ),
    failed: enabled && !documents && every.isError ? failureOf(every) : null,
  };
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
 * Select offers, on web and the phone alike. None until all of its files are
 * here: a tick list of some of them would read as the whole folder.
 */
export function movableFiles(
  place: ResourcesPlace,
  data: Pick<ResourcesData, "index" | "folderRows" | "viewer">,
): ResourceDocumentRow[] {
  const index = data.index;
  if (!index || !place.whole) return [];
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
 * first, from the whole library. Nothing is read until `enabled`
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
  const { library, failed: unread } = useResourceSearchLibrary({ enabled });
  const failure = resources.failed ? resources : unread;
  const documents = useMemo(
    () =>
      enabled && resources.index && library
        ? searchResources(resources.index, library, query)
        : undefined,
    [enabled, resources.index, library, query],
  );
  return {
    documents,
    loading: enabled && !documents && !failure,
    failed: enabled && !!failure,
    error: failure?.error,
    retrying: failure?.retrying ?? false,
    retry: () => failure?.retry(),
  };
}
