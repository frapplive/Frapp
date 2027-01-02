import { describe, expect, it, vi } from "vitest";
import type { ShellAccess } from "@repo/validation";
import { mayUploadDocuments, type ResourceViewer } from "./resource-menu";
import type { MinutesList } from "./resources-minutes";
import {
  folderAdds,
  minutesFilterRows,
  resourcesAdds,
  resourcesPlaceAdds,
} from "./resources-page-model";
import type { ResourcesData, ResourcesPlace } from "./resources-view";

describe("Resources' page model", () => {
  it("offers Upload to whoever uploads or manages documents", () => {
    const viewer = { userId: "u", manages: false, uploads: false };
    expect(mayUploadDocuments(viewer)).toBe(false);
    expect(mayUploadDocuments({ ...viewer, uploads: true })).toBe(true);
    expect(mayUploadDocuments({ ...viewer, manages: true })).toBe(true);
    // Not while the chapter is chat only (#8877).
    expect(
      mayUploadDocuments({ ...viewer, manages: true, readOnly: true }),
    ).toBe(false);
  });

  it("has the Minutes filter only where there is a Minutes list", () => {
    const onChange = vi.fn();
    expect(minutesFilterRows(null, "all", onChange)).toEqual([]);
    const list = {
      counts: { all: 4, chapter: 1, exec: 2, committee: 1 },
    } as unknown as MinutesList;
    const [row] = minutesFilterRows(list, "exec", onChange);
    expect(row?.value).toBe("exec");
    expect(row?.options.map((option) => option.label)).toEqual([
      "All 4",
      "Chapter 1",
      "Exec 2",
      "Committees 1",
    ]);
  });

  describe("what each heading's plus adds on Resources' own page", () => {
    const run = {
      minutes: vi.fn(),
      backwork: vi.fn(),
      files: vi.fn(),
      folder: vi.fn(),
    };
    const member = { userId: "u", manages: false, uploads: false };
    const adds = (
      permissions: string[],
      viewer: Partial<ResourceViewer> = {},
      access: Partial<ShellAccess> = {},
    ) => {
      const all = resourcesAdds(
        {
          viewer: { ...member, ...viewer },
          access: { permissions, enabledModules: null, ...access },
        },
        run,
      );
      return {
        minutes: all.minutes.map(({ label }) => label),
        backwork: all.backwork.map(({ label }) => label),
        files: all.files.map(({ label }) => label),
      };
    };

    it("is nothing for a member who can add nothing", () => {
      expect(adds([])).toEqual({ minutes: [], backwork: [], files: [] });
    });

    it("is one thing for backwork, and files with a folder for who manages them", () => {
      expect(adds(["backwork:upload"]).backwork).toEqual(["Upload backwork"]);
      expect(adds([], { uploads: true }).files).toEqual(["Upload files"]);
      expect(adds([], { manages: true }).files).toEqual([
        "Upload files",
        "New folder",
      ]);
    });

    it("is nothing while the chapter is chat only", () => {
      expect(
        adds(
          ["*"],
          { manages: true, uploads: true, readOnly: true },
          { chatOnly: true },
        ),
      ).toEqual({ minutes: [], backwork: [], files: [] });
    });

    it("does what it says", () => {
      resourcesAdds(
        {
          viewer: { ...member, manages: true },
          access: { permissions: [], enabledModules: null },
        },
        run,
      ).files[1]!.onSelect();
      expect(run.folder).toHaveBeenCalledOnce();
      expect(run.files).not.toHaveBeenCalled();
    });
  });

  describe("what a page inside Resources adds", () => {
    const access = { permissions: [], enabledModules: null };
    const officer = { permissions: ["*"], enabledModules: null };
    const member = { userId: "u", manages: false, uploads: false };
    const folder = (myCanAdd: boolean) =>
      ({
        label: "Exec",
        folder: { name: "Exec", my_can_add: myCanAdd },
      }) as unknown as ResourcesPlace;
    const data = (over: Partial<ResourcesData> = {}) =>
      ({
        index: {},
        viewer: member,
        buttonsFor: member,
        ...over,
      }) as unknown as ResourcesData;

    it("is files in a folder this member may add to, whatever their role", () => {
      expect(resourcesPlaceAdds(folder(true), data(), access)).toBe("files");
      expect(resourcesPlaceAdds(folder(false), data(), access)).toBeNull();
      const uploadTo = vi.fn();
      const plus = folderAdds(folder(true), data(), uploadTo);
      expect(plus.label).toBe("Upload to Exec");
      plus.adds[0]!.onSelect();
      expect(uploadTo).toHaveBeenCalledWith("Exec");
      expect(folderAdds(folder(false), data(), uploadTo).adds).toEqual([]);
    });

    it("waits for the library before a folder says who may add to it", () => {
      const kept = { index: null } as Partial<ResourcesData>;
      expect(resourcesPlaceAdds(folder(false), data(kept), access)).toBeNull();
      expect(
        resourcesPlaceAdds(
          folder(false),
          data({ ...kept, buttonsFor: { ...member, uploads: true } }),
          access,
        ),
      ).toBe("files");
    });

    it("is minutes among the meetings for who records them, and files for who doesn't", () => {
      const meetings = {
        label: "All meetings",
        folder: {
          name: "Minutes",
          my_can_add: true,
          minutes_series_key: "chapter",
        },
      } as unknown as ResourcesPlace;
      expect(resourcesPlaceAdds(meetings, data(), officer)).toBe("minutes");
      expect(resourcesPlaceAdds(meetings, data(), access)).toBe("files");
    });
  });
});
