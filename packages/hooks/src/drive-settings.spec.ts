import { describe, expect, it } from "vitest";
import { driveRootFolder } from "./drive-settings";

const connection = { folder_id: "d-root" };
const folders = [
  { id: "f-1", drive_folder_id: null, my_level: "manage" },
  { id: "f-2", drive_folder_id: "d-sub", my_level: "manage" },
  { id: "f-3", drive_folder_id: "d-root", my_level: "manage" },
];

describe("driveRootFolder (3C13, #7505)", () => {
  it("finds the folder sync made for the connected Drive folder", () => {
    expect(driveRootFolder(folders, connection)?.id).toBe("f-3");
  });

  it("is null for a viewer who can't manage it", () => {
    expect(
      driveRootFolder(
        folders.map((folder) => ({ ...folder, my_level: "edit" })),
        connection,
      ),
    ).toBeNull();
  });

  it("is null before the first pass, or with nothing connected", () => {
    expect(driveRootFolder(folders.slice(0, 2), connection)).toBeNull();
    expect(driveRootFolder(folders, null)).toBeNull();
    expect(driveRootFolder(undefined, connection)).toBeNull();
  });
});
