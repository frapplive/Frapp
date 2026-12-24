import { describe, expect, it } from "vitest";
import { buildFolderTree, type FolderTreeNode } from "./document-folder-tree";

type F = { name: string; pinned?: boolean; starred?: boolean };
const f = (name: string, marks: Partial<F> = {}): F => ({ name, ...marks });

/** The tree as indented labels, so a case reads as the rail would. */
function outline(nodes: readonly FolderTreeNode<F>[], depth = 0): string[] {
  return nodes.flatMap((node) => [
    `${"  ".repeat(depth)}${node.label}`,
    ...outline(node.children, depth + 1),
  ]);
}

const FIJI = [
  f("Town in Fiji"),
  f("Town in Fiji / Rush"),
  f("Town in Fiji / Rush / 2024"),
  f("Town in Fiji / Rush / 2024 / Flyers"),
  f("Town in Fiji / Rush / 2025"),
  f("Town in Fiji / Formal"),
  f("Bylaws"),
];

describe("buildFolderTree", () => {
  it("draws a synced Drive tree under its parents, each row its own name", () => {
    expect(outline(buildFolderTree(FIJI))).toEqual([
      "Town in Fiji",
      "  Rush",
      "    2024",
      "      Flyers",
      "    2025",
      "  Formal",
      "Bylaws",
    ]);
  });

  it("keeps the officers' order at every level, whatever order parents come in", () => {
    const tree = buildFolderTree([
      f("Rush / Shirts"),
      f("Bylaws"),
      f("Rush"),
      f("Rush / Flyers"),
    ]);
    expect(outline(tree)).toEqual(["Bylaws", "Rush", "  Shirts", "  Flyers"]);
  });

  it("names each folder's parent for a row drawn away from its place", () => {
    const tree = buildFolderTree(FIJI);
    expect(tree[0]!.children[0]!.children[0]!.children[0]!.parentName).toBe(
      "Town in Fiji / Rush / 2024",
    );
    expect(tree[1]!.parentName).toBeNull();
  });

  it("puts a folder whose parent the member can't see under the nearest one they can, reading the rest of its name", () => {
    // "Town in Fiji / Rush" is hidden from this member (its own list).
    const tree = buildFolderTree([
      f("Town in Fiji"),
      f("Town in Fiji / Rush / 2024"),
      f("Town in Fiji / Formal"),
    ]);
    expect(outline(tree)).toEqual([
      "Town in Fiji",
      "  Rush / 2024",
      "  Formal",
    ]);
  });

  it("invents no row: with no folder above it, a folder stays at the top under its whole name", () => {
    const tree = buildFolderTree([
      f("Town in Fiji / Rush"),
      f("Town in Fiji / Rush / 2024"),
      f("Town in Fiji / Formal"),
    ]);
    expect(outline(tree)).toEqual([
      "Town in Fiji / Rush",
      "  2024",
      "Town in Fiji / Formal",
    ]);
  });

  it("leaves a typed name holding ' / ' as one row when nothing is named by its first part", () => {
    expect(
      outline(buildFolderTree([f("Rush / Recruitment"), f("Bylaws")])),
    ).toEqual(["Rush / Recruitment", "Bylaws"]);
  });

  it("nests by whole parts, not by a name that merely starts the same", () => {
    expect(
      outline(buildFolderTree([f("Rush"), f("Rush 2024"), f("Rushes / A")])),
    ).toEqual(["Rush", "Rush 2024", "Rushes / A"]);
  });

  it("follows a shortened Drive path where its parent exists, and stays whole where it doesn't", () => {
    const tree = buildFolderTree([
      f("Chapter files"),
      f("Chapter files / … / 2025"),
      f("Chapter files / … / 2025 / Flyers"),
    ]);
    expect(outline(tree)).toEqual([
      "Chapter files",
      "  … / 2025",
      "    Flyers",
    ]);
  });
});
