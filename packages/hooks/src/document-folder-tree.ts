import { DOCUMENT_FOLDER_PATH_SEPARATOR as FOLDER_PATH_SEPARATOR } from "@repo/validation";

/**
 * Documents' folders drawn as a tree (#5337, Shawn's pick of option C).
 *
 * Folders don't nest in the data: a chapter's folders are one flat list, and
 * Google Drive sync names a subfolder by its path ("Chapter files / Rush /
 * 2024", `chapter-docs.md` § Google Drive folder). This reads that list as a
 * tree for the folder rail on web and the phone's Folder filter, so a
 * synced Drive tree reads the way it does in Drive, without changing what is
 * stored, who can see what, or which files a folder holds.
 *
 * A folder sits under another only when the other is a folder this member
 * has: its parent is the longest name that is its own name cut at a
 * `DOCUMENT_FOLDER_PATH_SEPARATOR` (" / "). Nothing is invented, so:
 *
 * - every row is a real folder that opens its own files, never a heading;
 * - a folder whose parent the member can't see, or that sync left out, sits
 *   under the nearest folder above it that they have, or at the top, reading
 *   the rest of its own name ("Rush / 2024"). It shows no more of a hidden
 *   folder's name than its own name already does;
 * - a name an officer typed with " / " in it ("Rush / Recruitment") stays one
 *   row unless a folder named "Rush" exists, in which case it reads as one of
 *   Rush's, as the officer most likely meant.
 *
 * Kept free of React, like `document-library.ts`, so both apps run the same
 * rule over plain rows.
 */

export type FolderTreeNode<F> = {
  folder: F;
  /** The row's own name: the part of the folder's name past its parent's. */
  label: string;
  /**
   * The name of the folder this one sits under, or `null` at the top. Shown
   * under a folder drawn away from its place (Pinned, Starred) so two
   * "Flyers" read apart.
   */
  parentName: string | null;
  /** Folders under this one, in the list's order. */
  children: FolderTreeNode<F>[];
  /** The folder's place in the list it was built from, for re-sorting. */
  index: number;
};

/**
 * The tree, in the order of `folders` (the officers' order): a parent's
 * children keep their order among themselves, and the top level keeps its.
 */
export function buildFolderTree<F extends { name: string }>(
  folders: readonly F[],
): FolderTreeNode<F>[] {
  const byName = new Map<string, FolderTreeNode<F>>();
  const nodes = folders.map((folder, index) => {
    const node: FolderTreeNode<F> = {
      folder,
      label: folder.name,
      parentName: null,
      children: [],
      index,
    };
    // Names are unique within a chapter; a duplicate would only come from
    // the derived fallback, which dedupes, so the first one wins.
    if (!byName.has(folder.name)) byName.set(folder.name, node);
    return node;
  });

  const roots: FolderTreeNode<F>[] = [];
  for (const node of nodes) {
    const parent = nearestParent(node.folder.name, byName);
    if (parent && parent !== node) {
      node.parentName = parent.folder.name;
      node.label = node.folder.name.slice(
        parent.folder.name.length + FOLDER_PATH_SEPARATOR.length,
      );
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

function nearestParent<N>(
  name: string,
  byName: { get: (name: string) => N | undefined },
): N | null {
  let cut = name.lastIndexOf(FOLDER_PATH_SEPARATOR);
  while (cut > 0) {
    const parent = byName.get(name.slice(0, cut));
    if (parent) return parent;
    cut = name.lastIndexOf(FOLDER_PATH_SEPARATOR, cut - 1);
  }
  return null;
}
