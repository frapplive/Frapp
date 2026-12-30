import type { components } from "@repo/api-sdk";
import {
  MINUTES_READERS_COPY,
  DOCUMENT_FOLDER_PATH_ELLIPSIS,
  DOCUMENT_FOLDER_PATH_SEPARATOR,
} from "@repo/validation";
import type { ChannelAccessOption } from "./channel-access";
import { buildFolderTree, type FolderTreeNode } from "./document-folder-tree";
import { countOf } from "./google-drive-line";
import {
  NO_DOCUMENT_FILTERS,
  queryDocuments,
  toLibraryDocuments,
  type FileKind,
  type LibraryDocument,
  type LibrarySourceDocument,
} from "./document-library";

/**
 * Resources as the new screens browse it (cutover 3C, #6453; boards R4Docs,
 * R4Folder, R4Inside and R4Search in `spec/ui/reference/MANIFEST.md`): you
 * step into a folder, the path across the top takes you back, and a search
 * says where each file lives (Paul, 2026-11-28).
 *
 * The chapter's folders are still one flat list named by path
 * (`chapter-docs.md` § Structure), and `buildFolderTree` still decides what
 * sits under what. This reads that tree as places to stand in: what each
 * holds, its path, and the facts its row shows. Three things differ from the
 * legacy rail:
 *
 * - **The Drive's wrapper is skipped.** The connected Drive folder holds
 *   everything sync brings in, so its own folders are the first level
 *   ("The wrapper folder that only holds the Drive's name is skipped",
 *   manifest note `s-r4-change`). Its own files join the files at the top.
 * - **"…" is a row.** Sync shortens a path too long for a folder name to
 *   "Chapter files / … / 2025 / Flyers" (`folderPath` in the API). No folder
 *   is named "Chapter files / …", so the tree would list each of those
 *   beside its siblings under the rest of its name. They are drawn inside
 *   one "…" row instead, as R4Docs draws it. That row is no folder: it has
 *   no id, no menu and no lists of its own.
 * - **A folder's files are sorted by name**, and its folders keep the
 *   list's order (the officers' order, then name).
 *
 * Kept free of React, like `document-library.ts`, so web and the phone run
 * one rule over plain rows, and so it can be timed over a real library
 * (4,172 documents in 642 folders) without a screen.
 */

/** A folder and a file as the API answers them. */
export type ResourceFolderRow = components["schemas"]["DocumentFolderDto"] &
  Partial<
    Pick<
      components["schemas"]["CountedDocumentFolderDto"],
      "files" | "changed_at"
    >
  >;
export type ResourceDocumentRow = components["schemas"]["ChapterDocumentDto"];

/** The fields of a `GET /v1/documents/folders` row a place reads. */
export type ResourceFolderSource = {
  id: string;
  name: string;
  /** Null or absent: everyone who can open Resources sees it. */
  who_can_see?: readonly string[] | null;
  /** Set on a folder that mirrors a Google Drive folder. */
  drive_folder_id?: string | null;
  /**
   * How many files are directly in it and when one last changed, where the
   * documents given are not all of them (`GET /v1/documents/summary`). Left
   * out, the documents given are what it holds.
   */
  files?: number;
  changed_at?: string | null;
  /**
   * What its row says of everything inside it, where the folders given are
   * not all of them either (a device's kept copy, `kept-lists.ts`).
   */
  facts?: ResourceFolderFacts;
};

/** The fields of a `GET /v1/documents` row a place reads. */
export type ResourceDocumentSource = LibrarySourceDocument & {
  /** The Drive file's modified time when it was last copied; null on an upload. */
  drive_modified_at?: string | null;
};

/** What a folder's row says about what is inside it. */
export type ResourceFolderFacts = {
  /** The folders directly inside it (R4Docs: Committees' "15 folders"). */
  folders: number;
  /** The files inside it at every depth (Committees' "2,169 files"). */
  files: number;
  /** When a file inside it, at any depth, last changed; null when it holds none. */
  changedAt: string | null;
  /** Not everyone can see it: the folder has a who-can-see list. */
  limited: boolean;
};

/** Somewhere to stand in Resources: a folder, or the "…" row. */
export type ResourcePlace<
  F extends ResourceFolderSource = ResourceFolderSource,
  D extends ResourceDocumentSource = ResourceDocumentSource,
> = {
  /**
   * What an address names it by: the folder's id, or `gap:<id>` for the "…"
   * row inside that folder (`gap:top` when it sits at the top).
   */
  key: string;
  /** The folder, or null for the "…" row, which is none. */
  folder: F | null;
  /** Its own name: the part of the folder's name past its parent's. */
  label: string;
  /** The place it sits in, or null at the top. */
  parent: ResourcePlace<F, D> | null;
  /** The folders inside it, in the list's order, "…" last. */
  folders: ResourcePlace<F, D>[];
  /** The files directly in it, by name: all of them only once it is `whole`. */
  files: D[];
  /** `files` is every file in it, so opening it has nothing left to read. */
  whole: boolean;
  facts: ResourceFolderFacts;
  /**
   * Where it lives, as a search result says it: its path from the top,
   * itself last ("Committees / Stewardship / Fall 2026").
   */
  where: string;
};

export type ResourceIndex<
  F extends ResourceFolderSource = ResourceFolderSource,
  D extends ResourceDocumentSource = ResourceDocumentSource,
> = {
  /** The first level's folders. */
  folders: ResourcePlace<F, D>[];
  /**
   * The files at the top: those in no folder, those in the skipped wrapper
   * itself, and a file whose folder this member can't see (their own
   * upload), which would otherwise be out of reach.
   */
  files: D[];
  /** The Drive's wrapper folder that was skipped, or null. */
  wrapper: F | null;
  /** Every place by its key. */
  byKey: ReadonlyMap<string, ResourcePlace<F, D>>;
  /** Every folder's place by the folder's full name, as a document names it. */
  byFolderName: ReadonlyMap<string, ResourcePlace<F, D>>;
  /** Every document given, in the order it arrived. */
  documents: readonly D[];
  /** How many files there are, those not given included. */
  count: number;
};

const GAP_PREFIX =
  DOCUMENT_FOLDER_PATH_ELLIPSIS + DOCUMENT_FOLDER_PATH_SEPARATOR;

/**
 * When a document last changed, as far as the API says: the Drive file's own
 * modified time for a copy, else when it was added. A rename or a new
 * version made in Frapp isn't recorded as a time, so neither moves it
 * (#7307).
 */
export function documentChangedAt(doc: {
  created_at: string;
  drive_modified_at?: string | null;
}): string {
  return doc.drive_modified_at || doc.created_at;
}

/** `iso` as a time to compare, or null when it isn't one. */
export function changedTime(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const time = Date.parse(iso);
  return Number.isNaN(time) ? null : time;
}

/** Newest first; a time that can't be read goes last. */
function newestFirst(a: string, b: string): number {
  return (
    (changedTime(b) ?? Number.NEGATIVE_INFINITY) -
    (changedTime(a) ?? Number.NEGATIVE_INFINITY)
  );
}

const TITLE_ORDER = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

function byTitle(a: { title: string }, b: { title: string }): number {
  return TITLE_ORDER.compare(a.title || "", b.title || "");
}

/** `files` in the order a folder lists them. */
export function byName<D extends { title: string }>(files: readonly D[]): D[] {
  return [...files].sort(byTitle);
}

/** How much of the connected folder's name sync keeps in a shortened path. */
const SHORTENED_HEAD_MAX = 40;

/** A name sync gave a second folder of the same name: "Chapter files (2)". */
const NUMBERED = / \(\d+\)$/;

/**
 * `folders` with each shortened name read under the Drive folder it came
 * from. Sync builds a shortened name from the connected folder's name in
 * Drive, cut to 40 characters (`folderPath` in the API), while that folder's
 * own row keeps its whole name, and a number when an officer's folder had
 * the name first ("Chapter files (2)"). Read as written, "Chapter files / …
 * / 2025" would then sit under the officer's folder, or under nothing. So
 * the tree is built from a copy whose shortened names lead with the Drive
 * folder's real name; every place still holds the folder as the API gave
 * it. Only folders from Drive are touched.
 */
function underTheirDrive<F extends ResourceFolderSource>(
  folders: readonly F[],
): readonly F[] {
  const heads = new Map<string, string>();
  for (const folder of folders) {
    if (
      !folder.drive_folder_id ||
      folder.name.includes(DOCUMENT_FOLDER_PATH_SEPARATOR)
    ) {
      continue;
    }
    for (const name of [folder.name, folder.name.replace(NUMBERED, "")]) {
      const head = name.slice(0, SHORTENED_HEAD_MAX).trim();
      if (head !== folder.name) heads.set(head, folder.name);
    }
  }
  if (heads.size === 0) return folders;
  const mark = DOCUMENT_FOLDER_PATH_SEPARATOR + GAP_PREFIX;
  return folders.map((folder) => {
    const cut = folder.drive_folder_id ? folder.name.indexOf(mark) : -1;
    const drive = cut > 0 ? heads.get(folder.name.slice(0, cut)) : undefined;
    return drive === undefined
      ? folder
      : { ...folder, name: drive + folder.name.slice(cut) };
  });
}

/**
 * The library as places. `folders` is the member's folder list in the
 * order the API gives it; `documents` is every document they see, or the
 * ones Resources opens with beside folders that carry their counts.
 */
export function buildResourceIndex<
  F extends ResourceFolderSource,
  D extends ResourceDocumentSource,
>(folders: readonly F[], documents: readonly D[]): ResourceIndex<F, D> {
  type Place = ResourcePlace<F, D>;
  const byKey = new Map<string, Place>();
  const byFolderName = new Map<string, Place>();

  const filed = new Map<string, D[]>();
  const loose: D[] = [];
  const names = new Set(folders.map((folder) => folder.name));
  const asGiven = new Map(folders.map((folder) => [folder.id, folder]));
  for (const doc of documents) {
    const name = doc.folder;
    if (!name || !names.has(name)) {
      loose.push(doc);
      continue;
    }
    const list = filed.get(name);
    if (list) list.push(doc);
    else filed.set(name, [doc]);
  }

  const emptyFacts = (limited: boolean): ResourceFolderFacts => ({
    folders: 0,
    files: 0,
    changedAt: null,
    limited,
  });

  const placeOf = (
    node: FolderTreeNode<F>,
    label: string,
    parent: Place | null,
  ): Place => {
    // The tree may hold a copy under another name (`underTheirDrive`).
    const folder = asGiven.get(node.folder.id) ?? node.folder;
    const inFolder = filed.get(folder.name) ?? [];
    const place: Place = {
      key: folder.id,
      folder,
      label,
      parent,
      folders: [],
      files: byName(inFolder),
      whole: inFolder.length >= (folder.files ?? 0),
      facts: emptyFacts(folder.who_can_see != null),
      where: "",
    };
    place.folders = placesOf(node.children, place);
    return place;
  };

  /** `nodes` as places inside `parent`, the ones named past a "…" in one row. */
  const placesOf = (
    nodes: readonly FolderTreeNode<F>[],
    parent: Place | null,
  ): Place[] => {
    const places: Place[] = [];
    const past: FolderTreeNode<F>[] = [];
    for (const node of nodes) {
      if (parent !== null && node.label.startsWith(GAP_PREFIX)) past.push(node);
      else places.push(placeOf(node, node.label, parent));
    }
    if (past.length > 0 && parent !== null) {
      const gap: Place = {
        key: `gap:${parent.key}`,
        folder: null,
        label: DOCUMENT_FOLDER_PATH_ELLIPSIS,
        parent,
        folders: [],
        files: [],
        whole: true,
        facts: emptyFacts(false),
        where: "",
      };
      gap.folders = past.map((node) =>
        placeOf(node, node.label.slice(GAP_PREFIX.length), gap),
      );
      places.push(gap);
    }
    return places;
  };

  let top = placesOf(buildFolderTree(underTheirDrive(folders)), null);

  // The Drive's wrapper: a folder at the top that mirrors a Drive folder
  // and holds folders. Its name is the Drive folder's own, so it has no
  // path in it; a synced folder at the top with one ("Rush / 2024") is one
  // whose parent this member can't see, and stays a row.
  const wrapperPlace =
    top.find(
      (place) =>
        !!place.folder?.drive_folder_id &&
        place.folders.length > 0 &&
        !place.folder.name.includes(DOCUMENT_FOLDER_PATH_SEPARATOR),
    ) ?? null;
  let topFiles = loose;
  if (wrapperPlace) {
    top = top.flatMap((place) => {
      if (place !== wrapperPlace) return [place];
      return place.folders.map((inside) => {
        inside.parent = null;
        // The "…" row was keyed by the wrapper it sat in.
        if (inside.folder === null) inside.key = "gap:top";
        return inside;
      });
    });
    topFiles = [...topFiles, ...wrapperPlace.files];
  }

  const settle = (place: Place): void => {
    byKey.set(place.key, place);
    if (place.folder) byFolderName.set(place.folder.name, place);
    place.where = place.parent
      ? place.parent.where + DOCUMENT_FOLDER_PATH_SEPARATOR + place.label
      : place.label;
    let files = Math.max(place.files.length, place.folder?.files ?? 0);
    let changedAt: string | null = null;
    const see = (iso: string | null) => {
      if (iso === null || changedTime(iso) === null) return;
      if (changedAt === null || newestFirst(iso, changedAt) < 0)
        changedAt = iso;
    };
    see(place.folder?.changed_at ?? null);
    for (const doc of place.files) see(documentChangedAt(doc));
    for (const inside of place.folders) {
      settle(inside);
      files += inside.facts.files;
      see(inside.facts.changedAt);
    }
    place.facts = place.folder?.facts ?? {
      folders: place.folders.length,
      files,
      changedAt,
      // The "…" row is as open as what it holds: limited only when all of
      // it is.
      limited: place.folder
        ? place.folder.who_can_see != null
        : place.folders.every((inside) => inside.facts.limited),
    };
  };
  for (const place of top) settle(place);

  return {
    folders: top,
    files: byName(topFiles),
    wrapper: wrapperPlace?.folder ?? null,
    byKey,
    byFolderName,
    documents,
    count: top.reduce(
      (count, place) => count + place.facts.files,
      topFiles.length,
    ),
  };
}

/**
 * The path across the top, outermost first and the place itself last
 * (R4Folder: "Documents / Committees"). The screen leads it with the view's
 * own name. Empty at the top.
 */
export function resourcePath<
  F extends ResourceFolderSource,
  D extends ResourceDocumentSource,
>(place: ResourcePlace<F, D> | null): ResourcePlace<F, D>[] {
  const path: ResourcePlace<F, D>[] = [];
  for (let at = place; at !== null; at = at.parent) {
    path.unshift(at);
  }
  return path;
}

/** The place a document is filed in, or null for a file at the top. */
export function resourcePlaceOf<
  F extends ResourceFolderSource,
  D extends ResourceDocumentSource,
>(
  index: ResourceIndex<F, D>,
  doc: { folder?: string | null },
): ResourcePlace<F, D> | null {
  const place = doc.folder ? index.byFolderName.get(doc.folder) : undefined;
  if (!place) return null;
  // A file in the skipped wrapper itself is listed at the top.
  return index.wrapper !== null && place.folder === index.wrapper
    ? null
    : place;
}

/**
 * Where a file lives, for a row that stands away from it
 * ("Committees / Stewardship / Fall 2026"), or null at the top.
 */
export function resourceWhere<
  F extends ResourceFolderSource,
  D extends ResourceDocumentSource,
>(index: ResourceIndex<F, D>, doc: { folder?: string | null }): string | null {
  return resourcePlaceOf(index, doc)?.where ?? null;
}

/**
 * A folder row's line (R4Docs: "15 folders · 2,169 files · Actives";
 * R4Folder: "1 folder · 8 files", "5 files"). `audience` is who sees it
 * ({@link resourceAudienceLabel}), given at the first level, where rows say
 * it, and left out inside a folder, where the header says it once.
 */
export function resourceFolderLine(
  facts: Pick<ResourceFolderFacts, "folders" | "files">,
  audience?: string | null,
): string {
  const parts: string[] = [];
  if (facts.folders > 0) parts.push(countOf(facts.folders, "folder"));
  if (facts.files > 0) parts.push(countOf(facts.files, "file"));
  if (parts.length === 0) parts.push("Empty");
  if (audience) parts.push(audience);
  return parts.join(" · ");
}

/**
 * Who sees a folder open to the whole chapter: a deliberate choice since
 * folders start closed (#7889), so it is the one that is marked.
 */
export const RESOURCE_AUDIENCE_EVERYONE = MINUTES_READERS_COPY.everyone;

/** Who sees a limited folder, when its list can't be named. */
export const RESOURCE_AUDIENCE_LIMITED = "Limited";

/**
 * Who sees a folder, in a word or two (#7891): "Actives", "Actives and Exec
 * board", "Everyone in the chapter". A folder now starts closed to the
 * chapter's Actives and its maker's tier and every tier above
 * (`defaultFolderList`, #7889), so the tiers a list names from the top of
 * the chapter down (`options` lists tiers top first) go unnamed beside
 * anything else, whoever made the folder and whoever looks: the default
 * reads "Actives", whatever the chapter calls that role. Tiers and roles
 * read by name, up to two. A pledge class, a removed entry, more than two
 * names, and any list while the options aren't known (`options` is what
 * `GET /v1/documents/access-options` offers, which a member without a level
 * anywhere can't read) say "Limited" rather than name people it may not
 * mean.
 */
export function resourceAudienceLabel(
  whoCanSee: readonly string[] | null | undefined,
  options?: readonly Pick<ChannelAccessOption, "entry" | "kind" | "name">[],
): string {
  if (whoCanSee == null) return RESOURCE_AUDIENCE_EVERYONE;
  const byEntry = new Map(
    (options ?? []).map((option) => [option.entry.toLowerCase(), option]),
  );
  const listed = new Set(whoCanSee.map((entry) => entry.toLowerCase()));
  // The run of tiers the list holds from the top tier down.
  const topRun = new Set<string>();
  for (const option of options ?? []) {
    if (option.kind !== "tier") continue;
    const entry = option.entry.toLowerCase();
    if (!listed.has(entry)) break;
    topRun.add(entry);
  }
  const named: { name: string; top: boolean }[] = [];
  for (const entry of listed) {
    const option = byEntry.get(entry);
    if (!option || (option.kind !== "tier" && option.kind !== "role")) {
      return RESOURCE_AUDIENCE_LIMITED;
    }
    named.push({ name: option.name, top: topRun.has(entry) });
  }
  const others = named.filter((one) => !one.top);
  const names = (others.length > 0 ? others : named).map((one) => one.name);
  if (names.length === 0 || names.length > 2) return RESOURCE_AUDIENCE_LIMITED;
  return names.join(" and ");
}

/** Whether a folder's list is open to the whole chapter: the marked case. */
export function resourceAudienceOpen(
  whoCanSee: readonly string[] | null | undefined,
): boolean {
  return whoCanSee == null;
}

/** A file's kind in a word, as its row's meta line leads with it (R4Docs). */
export const FILE_KIND_WORD: Record<FileKind, string> = {
  minutes: "Minutes",
  pdf: "PDF",
  word: "Word",
  slides: "Slides",
  spreadsheet: "Sheet",
  image: "Image",
  other: "File",
};

/** One search result: the file, what it is, where it lives, when it changed. */
export type ResourceSearchRow<D extends ResourceDocumentSource> = {
  doc: D;
  kind: FileKind;
  /** Its folder's path, or null at the top. */
  where: string | null;
  /** Its folder's place, to open it, or null at the top. */
  placeKey: string | null;
  changedAt: string;
};

/**
 * The library's words, normalised once (`toLibraryDocuments`), so a
 * keystroke only matches. `uploaderName` names an uploader from the roster;
 * left out, a search doesn't match uploaders.
 */
export function prepareResourceSearch<D extends ResourceDocumentSource>(
  documents: readonly D[],
  uploaderName: (userId: string) => string | null = () => null,
): LibraryDocument<D>[] {
  return toLibraryDocuments(documents, uploaderName);
}

/** Every folder name inside `place`, itself included, for a scoped search. */
function folderNamesIn<
  F extends ResourceFolderSource,
  D extends ResourceDocumentSource,
>(place: ResourcePlace<F, D>, into: Set<string> = new Set()): Set<string> {
  if (place.folder) into.add(place.folder.name);
  for (const inside of place.folders) folderNamesIn(inside, into);
  return into;
}

/**
 * A search (R4Search): the documents that match, newest change first, each
 * saying where it lives, "because titles like BUDGET and Rush Budget
 * repeat". It matches as Documents always has (`queryDocuments`: every
 * word, a word's start, a near miss, or the query anywhere in the title,
 * folder and the rest). `within` narrows it to one place and everything
 * inside it ("Search in Committees"). Nothing typed finds nothing.
 */
export function searchResources<
  F extends ResourceFolderSource,
  D extends ResourceDocumentSource,
>(
  index: ResourceIndex<F, D>,
  library: readonly LibraryDocument<D>[],
  query: string,
  within: ResourcePlace<F, D> | null = null,
): ResourceSearchRow<D>[] {
  if (!query.trim()) return [];
  const names = within ? folderNamesIn(within) : null;
  const rows = names
    ? library.filter((row) => !!row.doc.folder && names.has(row.doc.folder))
    : library;
  // Times are read once, not in the comparator: a short query matches most
  // of a library of thousands.
  return (
    queryDocuments(rows, query, NO_DOCUMENT_FILTERS, "name", {
      now: new Date(0),
      semesterSince: null,
    })
      .map((row) => {
        const changedAt = documentChangedAt(row.doc);
        const place = resourcePlaceOf(index, row.doc);
        return {
          time: changedTime(changedAt) ?? Number.NEGATIVE_INFINITY,
          result: {
            doc: row.doc,
            kind: row.kind,
            where: place?.where ?? null,
            placeKey: place?.key ?? null,
            changedAt,
          },
        };
      })
      // Stable, so files changed at the same moment stay in name order.
      .sort((a, b) => (a.time === b.time ? 0 : b.time - a.time))
      .map(({ result }) => result)
  );
}
