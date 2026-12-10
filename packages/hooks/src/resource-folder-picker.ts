import { DOCUMENT_FOLDER_PATH_SEPARATOR } from "@repo/validation";
import { moveAccessNote } from "./document-library";
import type { ResourceViewer } from "./resource-menu";
import { optionMatchesSearch } from "./fuzzy-match";

/**
 * Where a file may go in Resources (cutover 3C6, #7298): the folders Upload,
 * Upload here and Move offer, worked out once so web's dialog and the
 * phone's sheet list the same places in the same order. The API decides
 * again on every write (`checkedMove`, `assertMayAddTo` in
 * `chapter-document.service.ts`); this keeps a place off the list that it
 * would refuse, so nothing listed is greyed (R4Menus' rule).
 *
 * A choice is named as Resources names its place: by the place's own label,
 * with the places above it as its line (`placeNamer` reads them from
 * `buildResourceIndex`'s places, which take a parent only where one exists
 * and leave out Drive's wrapper folder). Without an index, the name's last
 * part and the path above it stand in.
 */

/** The fields of a `GET /v1/documents/folders` row the picker reads. */
export type PickerFolder = {
  id: string;
  name: string;
  my_can_add: boolean;
  drive_folder_id?: string | null;
  who_can_see?: readonly string[] | null;
};

/** One place to put a file: a folder by its full name, or the top (`null`). */
export type FolderChoice = {
  /** The folder's full name, or `null` for the top of Documents. */
  name: string | null;
  /** Its own part ("Flyers"), or "Top of Documents". */
  label: string;
  /** The path above it ("Rush"), or null at the first level and the top. */
  path: string | null;
};

const SEPARATOR = DOCUMENT_FOLDER_PATH_SEPARATOR;

/** A folder's label and the path above it, as its place in Resources says them. */
export type FolderNamer = (
  name: string,
) => { label: string; path: string | null } | null;

/**
 * Names folders by their places in Resources' index: the place's label, and
 * the labels of the places above it.
 */
export function placeNamer(index: {
  byFolderName: ReadonlyMap<string, { label: string; parent: unknown }>;
}): FolderNamer {
  return (name) => {
    const place = index.byFolderName.get(name) as
      | { label: string; parent: { label: string; parent: unknown } | null }
      | undefined;
    if (!place) return null;
    const above: string[] = [];
    for (let at = place.parent; at; at = at.parent as typeof at) {
      above.unshift(at.label);
    }
    return { label: place.label, path: above.length > 0 ? above.join(SEPARATOR) : null };
  };
}

/** "Rush / Flyers" as its own part and the path above it. */
export function folderChoice(
  name: string | null,
  top: string,
  named?: FolderNamer,
): FolderChoice {
  if (name === null) return { name: null, label: top, path: null };
  const placed = named?.(name);
  if (placed) return { name, ...placed };
  const cut = name.lastIndexOf(SEPARATOR);
  return cut < 0
    ? { name, label: name, path: null }
    : {
        name,
        label: name.slice(cut + SEPARATOR.length),
        path: name.slice(0, cut),
      };
}

function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
}

/**
 * Where a new file may be uploaded: the top for whoever holds Upload
 * documents or Manage documents, and each folder the member may add a file
 * to (`my_can_add`: Can edit there, or Upload documents where they see it).
 */
export function uploadFolderChoices(
  folders: readonly PickerFolder[],
  viewer: Pick<ResourceViewer, "manages" | "uploads">,
  top: string,
  named?: FolderNamer,
): FolderChoice[] {
  const choices: FolderChoice[] = [];
  if (viewer.manages || viewer.uploads) choices.push(folderChoice(null, top));
  for (const folder of [...folders].sort(byName)) {
    if (folder.my_can_add) choices.push(folderChoice(folder.name, top, named));
  }
  return choices;
}

/** A Move's files, as far as where they may go depends on them. */
export type MovingFile = {
  folder?: string | null;
  uploaded_by?: string | null;
  who_can_see?: readonly string[] | null;
};

/**
 * Where a Move may put `files` (`checkedMove`): someone who manages
 * documents, or who uploaded every one of them, may put them in any folder
 * they see or at the top. Someone moving them only by their level in the
 * folder they're in adds a file where they land, so the top takes Upload
 * documents and a folder takes `my_can_add`. A folder every file is in
 * already is left out: moving there does nothing.
 */
export function moveFolderChoices(
  files: readonly MovingFile[],
  folders: readonly PickerFolder[],
  viewer: ResourceViewer,
  top: string,
  named?: FolderNamer,
): FolderChoice[] {
  const ownsAll =
    !!viewer.userId &&
    files.length > 0 &&
    files.every((file) => file.uploaded_by === viewer.userId);
  const free = viewer.manages || ownsAll;
  const from = new Set(files.map((file) => file.folder ?? null));
  const already = (name: string | null) => from.size === 1 && from.has(name);
  const choices: FolderChoice[] = [];
  if ((free || viewer.uploads) && !already(null)) {
    choices.push(folderChoice(null, top));
  }
  for (const folder of [...folders].sort(byName)) {
    if (already(folder.name)) continue;
    if (free || folder.my_can_add) {
      choices.push(folderChoice(folder.name, top, named));
    }
  }
  return choices;
}

/**
 * Whether a folder may be made at `inside` (`POST /v1/documents/folders`):
 * at the top for Manage documents; inside a folder for whoever may add a
 * file there, never inside one from Google Drive, which Drive names.
 */
export function mayMakeFolderIn(
  inside: PickerFolder | null,
  viewer: Pick<ResourceViewer, "manages">,
): boolean {
  if (inside === null) return viewer.manages;
  return inside.my_can_add && !inside.drive_folder_id;
}

/**
 * What moving `files` to `to` does to who sees them, said on its row before
 * the move (`moveAccessNote`, `chapter-docs.md` § Rename and move). For
 * several files from different folders or lists, the first that changes
 * speaks for them; null when none does.
 */
export function moveChoiceNote(
  files: readonly MovingFile[],
  folders: readonly PickerFolder[],
  to: string | null,
): string | null {
  for (const file of files) {
    const from = file.folder ?? null;
    if (from === to) continue;
    const note = moveAccessNote(
      { who_can_see: file.who_can_see ?? null },
      folders,
      from,
      to,
    );
    if (note) return note;
  }
  return null;
}

/** The choices a search keeps, by their name and path, in their order. */
export function matchingFolderChoices(
  choices: readonly FolderChoice[],
  query: string,
): FolderChoice[] {
  if (!query.trim()) return [...choices];
  return choices.filter((choice) =>
    optionMatchesSearch(
      { label: choice.label, detail: choice.path ?? undefined },
      query,
    ),
  );
}
