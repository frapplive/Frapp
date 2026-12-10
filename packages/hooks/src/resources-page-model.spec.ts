import { describe, expect, it, vi } from "vitest";
import type { MinutesList } from "./resources-minutes";
import {
  mayUploadDocuments,
  minutesFilterRows,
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
});
