import { describe, expect, it, vi } from "vitest";
import { mayUploadDocuments } from "./resource-menu";
import type { MinutesList } from "./resources-minutes";
import {
  minutesFilterRows,
  resourcesHeaderActions,
  resourcesHeaderEntries,
  resourcesHeaderShape,
  resourcesViewOptions,
} from "./resources-page-model";

describe("Resources' page model", () => {
  it("names the views a member has, in their order", () => {
    expect(resourcesViewOptions(["documents", "backwork"])).toEqual([
      { value: "documents", label: "Documents" },
      { value: "backwork", label: "Backwork" },
    ]);
  });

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

  describe("the header's actions beside Upload (#7900): never a menu of one", () => {
    const base = {
      view: "documents" as const,
      manages: false,
      atTop: true,
      inMinutes: false,
      mayStartMinutes: false,
      backworkAdmin: false,
    };

    it("gives a member nothing, at the top or in a folder", () => {
      const actions = resourcesHeaderActions(base);
      expect(actions).toEqual([]);
      expect(resourcesHeaderShape(actions)).toBe("none");
      expect(resourcesHeaderActions({ ...base, atTop: false })).toEqual([]);
    });

    it("gives an exec who manages and records both, as a menu, New folder first", () => {
      const actions = resourcesHeaderActions({
        ...base,
        manages: true,
        mayStartMinutes: true,
      });
      expect(actions).toEqual(["new-folder", "new-minutes"]);
      expect(resourcesHeaderShape(actions)).toBe("menu");
    });

    it("gives one action as its own button: a chair who records, or a manager", () => {
      for (const over of [{ mayStartMinutes: true }, { manages: true }]) {
        const actions = resourcesHeaderActions({ ...base, ...over });
        expect(actions).toHaveLength(1);
        expect(resourcesHeaderShape(actions)).toBe("button");
      }
    });

    it("offers New minutes in the Minutes folder, and nothing new in another folder", () => {
      const inFolder = {
        ...base,
        atTop: false,
        manages: true,
        mayStartMinutes: true,
      };
      expect(resourcesHeaderActions({ ...inFolder, inMinutes: true })).toEqual([
        "new-minutes",
      ]);
      expect(resourcesHeaderActions(inFolder)).toEqual([]);
    });

    it("gives Backwork's admin the clean-up, and nobody else anything there", () => {
      const backwork = {
        ...base,
        view: "backwork" as const,
        manages: true,
        mayStartMinutes: true,
      };
      expect(
        resourcesHeaderActions({ ...backwork, backworkAdmin: true }),
      ).toEqual(["clean-up"]);
      expect(resourcesHeaderActions(backwork)).toEqual([]);
    });

    it("draws the clean-up last, under a line, with each action's words", () => {
      expect(
        resourcesHeaderEntries(
          ["new-folder", "new-minutes", "clean-up"],
          (_action, label) => label,
        ),
      ).toEqual([
        "New folder",
        "New minutes",
        "separator",
        "Clean up courses, professors and departments",
      ]);
      expect(
        resourcesHeaderEntries(["clean-up"], (_a, label) => label),
      ).toEqual(["Clean up courses, professors and departments"]);
    });
  });
});
