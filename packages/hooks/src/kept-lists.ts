import type { DocumentStarIds } from "./use-documents";
import type { PhotoAlbumSummary } from "./use-photo-albums";
import { pickFields } from "./kept-rows";
import {
  buildResourceIndex,
  type ResourceDocumentRow,
  type ResourceFolderFacts,
  type ResourceFolderRow,
  type ResourcePlace,
} from "./resources-browse";

/**
 * What a device keeps of Resources and Photos between visits (Paul,
 * 2026-12-30): the names on each one's first page, so a return visit draws
 * the page while its read is out. Names only: no link to a file, no photo,
 * nothing said at a meeting, and not who may see or change a thing. What an
 * opened folder holds is read when it is opened.
 * (`spec/ui/resilience/caching.md` § Shell cache.)
 */

export const KEPT_FOLDER_FIELDS = [
  "id",
  "name",
  "pinned_at",
  "drive_folder_id",
  "minutes_series_key",
] as const;

export const KEPT_FILE_FIELDS = [
  "id",
  "title",
  "folder",
  "created_at",
  "drive_modified_at",
  "drive_file_id",
  "content_type",
  "pinned_at",
  "meeting_id",
] as const;

export const KEPT_ALBUM_FIELDS = ["id", "title", "photo_count"] as const;

/** What is worked out of the answers and kept beside their own fields. */
export const KEPT_LIST_EXTRAS = {
  folder: ["facts"],
  /** The name's ending, for a file of no declared type: it picks its tile. */
  file: ["ending"],
  album: ["limited_to", "covered"],
} as const;

type KeptFolder = Pick<
  ResourceFolderRow,
  (typeof KEPT_FOLDER_FIELDS)[number]
> & { facts: ResourceFolderFacts };

type KeptFile = Pick<ResourceDocumentRow, (typeof KEPT_FILE_FIELDS)[number]> & {
  ending?: string;
};

/** Resources' first page, as a device keeps it. */
export type KeptDocuments = { folders: KeptFolder[]; documents: KeptFile[] };

export type KeptAlbum = Pick<
  PhotoAlbumSummary,
  (typeof KEPT_ALBUM_FIELDS)[number]
> & {
  /** The locked channel it is for, whose name its lock says. */
  limited_to: string | null;
  covered: boolean;
};

/** An album drawn from its kept name: its cover is still to come. */
export type StillAlbum = PhotoAlbumSummary & { covered?: boolean };

const ENDING = /\.[a-z0-9]{1,8}$/i;

/**
 * Resources' summary, cut to the names on its first page: the folders of the
 * first level, the pinned ones, and the ones a named file is in, each with
 * what its row says of everything inside it.
 */
export function keptDocuments(data: unknown): KeptDocuments | undefined {
  const { folders, documents } = (data ?? {}) as {
    folders?: ResourceFolderRow[];
    documents?: ResourceDocumentRow[];
  };
  if (!Array.isArray(folders) || !Array.isArray(documents)) return undefined;
  const index = buildResourceIndex(folders, documents);
  const named = new Set<string>();
  const name = (place: ResourcePlace | null | undefined) => {
    for (let at = place; at; at = at.parent)
      if (at.folder) named.add(at.folder.id);
  };
  if (index.wrapper) named.add(index.wrapper.id);
  for (const place of index.folders) {
    name(place);
    // The "…" row is no folder: it is there by what is in it.
    if (!place.folder) place.folders.forEach(name);
  }
  for (const place of index.byKey.values())
    if (place.folder?.pinned_at) name(place);
  for (const doc of documents)
    if (doc.folder) name(index.byFolderName.get(doc.folder));
  return {
    folders: folders
      .filter((folder) => named.has(folder.id))
      .map((folder) => ({
        ...(pickFields(folder, KEPT_FOLDER_FIELDS) as Omit<
          KeptFolder,
          "facts"
        >),
        facts: index.byKey.get(folder.id)?.facts ?? {
          folders: 0,
          files: 0,
          changedAt: null,
          limited: folder.who_can_see != null,
        },
      })),
    documents: documents.map((doc) => {
      const ending = doc.content_type
        ? undefined
        : ENDING.exec(doc.storage_path ?? "")?.[0];
      return {
        ...(pickFields(doc, KEPT_FILE_FIELDS) as KeptFile),
        ...(ending ? { ending } : {}),
      };
    }),
  };
}

/**
 * The kept first page as the rows its lists draw. What wasn't kept reads as
 * the least it could be, so nothing offers a change from it.
 */
export function stillDocuments(kept: KeptDocuments): {
  folders: ResourceFolderRow[];
  documents: ResourceDocumentRow[];
} {
  return {
    folders: kept.folders.map(
      (folder) =>
        ({
          ...folder,
          who_can_see: folder.facts.limited ? [] : null,
          can_edit: [],
          can_manage: [],
          my_level: "view",
          my_can_add: false,
        }) as unknown as ResourceFolderRow,
    ),
    documents: kept.documents.map(
      ({ ending, ...doc }) =>
        ({
          ...doc,
          storage_path: ending ?? "",
          uploaded_by: null,
        }) as unknown as ResourceDocumentRow,
    ),
  };
}

/** The member's own stars: ids, for which of the kept rows stand under Starred. */
export function keptStars(data: unknown): DocumentStarIds | undefined {
  const stars = pickFields(data, ["folder_ids", "document_ids"]);
  return Array.isArray(stars?.folder_ids) && Array.isArray(stars.document_ids)
    ? (stars as unknown as DocumentStarIds)
    : undefined;
}

/** The albums by name, without their photos. */
export function keptAlbums(data: unknown): KeptAlbum[] | undefined {
  if (!Array.isArray(data)) return undefined;
  return (data as PhotoAlbumSummary[]).map((album) => ({
    ...(pickFields(album, KEPT_ALBUM_FIELDS) as Pick<
      PhotoAlbumSummary,
      (typeof KEPT_ALBUM_FIELDS)[number]
    >),
    limited_to: album.limited_to?.name ?? null,
    covered: album.cover != null,
  }));
}

/** The kept albums as the grid draws them, with no change offered on any. */
export function stillAlbums(kept: readonly KeptAlbum[]): StillAlbum[] {
  return kept.map(
    ({ limited_to, ...album }) =>
      ({
        ...album,
        limited_to: limited_to === null ? null : { name: limited_to },
        cover: null,
        cover_photo_id: null,
        cover_focus: null,
        can_edit: false,
      }) as unknown as StillAlbum,
  );
}

/** Whether an album has a cover, one still on its way included. */
export function hasCover(album: StillAlbum): boolean {
  return album.cover != null || album.covered === true;
}
