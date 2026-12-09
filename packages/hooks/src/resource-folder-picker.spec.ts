import { describe, expect, it } from "vitest";
import {
  folderChoice,
  matchingFolderChoices,
  mayMakeFolderIn,
  placeNamer,
  moveChoiceNote,
  moveFolderChoices,
  uploadFolderChoices,
  type PickerFolder,
} from "./resource-folder-picker";

const TOP = "Top of Documents";

const folders: PickerFolder[] = [
  { id: "f1", name: "Rush", my_can_add: true, who_can_see: null },
  { id: "f2", name: "Rush / Flyers", my_can_add: false, who_can_see: null },
  { id: "f3", name: "Exec", my_can_add: false, who_can_see: ["tier:exec"] },
  { id: "f4", name: "Drive", my_can_add: true, drive_folder_id: "d1", who_can_see: null },
];

const member = { userId: "u1", manages: false, uploads: false };

describe("folderChoice", () => {
  it("names a folder by its own part, with the path above it", () => {
    expect(folderChoice("Rush / Flyers", TOP)).toEqual({
      name: "Rush / Flyers",
      label: "Flyers",
      path: "Rush",
    });
    expect(folderChoice(null, TOP)).toEqual({ name: null, label: TOP, path: null });
  });
});

describe("placeNamer", () => {
  it("names a folder as Resources does, not by splitting its name", () => {
    const rush = { label: "Rush", parent: null };
    const index = {
      byFolderName: new Map<string, { label: string; parent: unknown }>([
        // No "Rush" folder: Resources shows this one whole, at the top.
        ["Rush / Recruitment", { label: "Rush / Recruitment", parent: null }],
        ["Rush", rush],
        ["Rush / Flyers", { label: "Flyers", parent: rush }],
      ]),
    };
    const named = placeNamer(index);
    expect(folderChoice("Rush / Recruitment", TOP, named)).toEqual({
      name: "Rush / Recruitment",
      label: "Rush / Recruitment",
      path: null,
    });
    expect(folderChoice("Rush / Flyers", TOP, named)).toEqual({
      name: "Rush / Flyers",
      label: "Flyers",
      path: "Rush",
    });
  });
});

describe("uploadFolderChoices", () => {
  it("offers the top only to Upload or Manage, and folders by my_can_add", () => {
    expect(uploadFolderChoices(folders, member, TOP).map((c) => c.name)).toEqual([
      "Drive",
      "Rush",
    ]);
    expect(
      uploadFolderChoices(folders, { ...member, uploads: true }, TOP)[0]!.name,
    ).toBeNull();
  });
});

describe("moveFolderChoices", () => {
  it("lets an uploader of every file put them anywhere they see, but not where they are", () => {
    const names = moveFolderChoices(
      [{ folder: "Rush", uploaded_by: "u1" }],
      folders,
      member,
      TOP,
    ).map((c) => c.name);
    expect(names).toEqual([null, "Drive", "Exec", "Rush / Flyers"]);
  });

  it("holds someone moving by their level to where they may add a file", () => {
    const names = moveFolderChoices(
      [{ folder: "Rush", uploaded_by: "someone" }],
      folders,
      member,
      TOP,
    ).map((c) => c.name);
    expect(names).toEqual(["Drive"]);
  });

  it("keeps every folder for several files from different places", () => {
    const names = moveFolderChoices(
      [
        { folder: "Rush", uploaded_by: "u1" },
        { folder: null, uploaded_by: "u1" },
      ],
      folders,
      member,
      TOP,
    ).map((c) => c.name);
    expect(names).toContain("Rush");
    expect(names).toContain(null);
  });
});

describe("mayMakeFolderIn", () => {
  it("takes Manage at the top and my_can_add inside, never in a Drive folder", () => {
    expect(mayMakeFolderIn(null, { manages: false })).toBe(false);
    expect(mayMakeFolderIn(null, { manages: true })).toBe(true);
    expect(mayMakeFolderIn(folders[0]!, { manages: false })).toBe(true);
    expect(mayMakeFolderIn(folders[3]!, { manages: true })).toBe(false);
  });
});

describe("moveChoiceNote", () => {
  it("says what a move into a folder with a list does", () => {
    expect(moveChoiceNote([{ folder: "Rush" }], folders, "Exec")).toBe(
      "Only people who can see Exec will see it.",
    );
    expect(moveChoiceNote([{ folder: "Rush" }], folders, "Drive")).toBeNull();
  });
});

describe("matchingFolderChoices", () => {
  it("matches a choice by its name or its path", () => {
    const choices = folders.map((folder) => folderChoice(folder.name, TOP));
    expect(matchingFolderChoices(choices, "fly").map((c) => c.name)).toEqual([
      "Rush / Flyers",
    ]);
    expect(matchingFolderChoices(choices, "")).toHaveLength(4);
  });
});
