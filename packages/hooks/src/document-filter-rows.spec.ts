import { describe, expect, it, vi } from "vitest";
import {
  documentFilterRows,
  markFilterFrom,
  markFilterValue,
} from "./document-filter-rows";
import { NO_MARK_FILTER } from "./document-library";
import {
  ANY_FILTER,
  clearFilters,
  filterValueLabel,
  filtersOn,
} from "./filter-rows";

const noop = () => {};

function rows(
  overrides: Partial<Parameters<typeof documentFilterRows>[0]> = {},
) {
  return documentFilterRows({
    folder: {
      options: [{ value: "Bylaws", label: "Bylaws" }],
      value: null,
      onChange: noop,
    },
    uploader: {
      options: [{ value: "u1", label: "Ada Byron" }],
      value: null,
      onChange: noop,
    },
    date: { value: null, semesterKnown: true, onChange: noop },
    kind: {
      options: [{ value: "pdf", label: "PDF" }],
      value: null,
      onChange: noop,
    },
    marks: { value: NO_MARK_FILTER, onChange: noop },
    sort: { value: "name", onChange: noop },
    ...overrides,
  });
}

describe("documentFilterRows (#5569)", () => {
  it("lists web's menu in its order, Folder first, Sort apart", () => {
    const built = rows();
    expect(built.map((row) => row.label)).toEqual([
      "Folder",
      "Uploaded by",
      "Date added",
      "File type",
      "Pinned and starred",
      "Sort",
    ]);
    expect(built.at(-1)!.isSort).toBe(true);
    expect(filtersOn(built)).toEqual([]);
  });

  it("leaves out a filter with nothing to offer", () => {
    const built = rows({
      folder: null,
      uploader: { options: [], value: null, onChange: noop },
      kind: { options: [], value: null, onChange: noop },
    });
    expect(built.map((row) => row.key)).toEqual(["date", "marks", "sort"]);
    expect(
      rows({ folder: { options: [], value: null, onChange: noop } })[0]!.key,
    ).toBe("uploader");
  });

  it("offers This semester only once the semesters have loaded", () => {
    const date = (semesterKnown: boolean) =>
      rows({
        date: { value: "semester", semesterKnown, onChange: noop },
      }).find((row) => row.key === "date")!;
    expect(date(true).options.map((o) => o.label)).toEqual([
      "Any time",
      "This semester",
      "Last 30 days",
    ]);
    expect(date(true).value).toBe("semester");
    expect(date(false).options.map((o) => o.label)).toEqual([
      "Any time",
      "Last 30 days",
    ]);
    expect(date(false).value).toBe(ANY_FILTER);
  });

  it("offers web's Custom range… and hands its pick to the screen (#6272)", () => {
    const onChange = vi.fn();
    const onPick = vi.fn();
    const date = (label: string | null) =>
      rows({
        date: {
          value: label ? "custom" : null,
          semesterKnown: true,
          onChange,
          custom: { label, onPick },
        },
      }).find((row) => row.key === "date")!;

    const unset = date(null);
    expect(unset.options.map((o) => o.label)).toEqual([
      "Any time",
      "This semester",
      "Last 30 days",
      "Custom range…",
    ]);
    expect(unset.value).toBe(ANY_FILTER);
    unset.onChange("custom");
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();

    const set = date("Since Sep 1, 2026");
    expect(set.value).toBe("custom");
    expect(filterValueLabel(set)).toBe("Since Sep 1, 2026");
    expect(filtersOn([set])).toHaveLength(1);
    set.onChange(ANY_FILTER);
    expect(onChange).toHaveBeenLastCalledWith(null);

    // The phone leaves it out: presets only.
    expect(
      rows()
        .find((row) => row.key === "date")!
        .options.map((o) => o.value),
    ).not.toContain("custom");
  });

  it("reads Pinned and Starred as one row, both on meaning either", () => {
    expect(markFilterValue(NO_MARK_FILTER)).toBeNull();
    expect(markFilterValue({ pinned: true, starred: false })).toBe("pinned");
    expect(markFilterValue({ pinned: false, starred: true })).toBe("starred");
    expect(markFilterValue({ pinned: true, starred: true })).toBe("either");
    for (const value of ["pinned", "starred", "either", null] as const) {
      expect(markFilterValue(markFilterFrom(value))).toBe(value);
    }

    const onChange = vi.fn();
    const marks = rows({ marks: { value: NO_MARK_FILTER, onChange } }).find(
      (row) => row.key === "marks",
    )!;
    marks.onChange("either");
    expect(onChange).toHaveBeenLastCalledWith({ pinned: true, starred: true });
    marks.onChange(ANY_FILTER);
    expect(onChange).toHaveBeenLastCalledWith(NO_MARK_FILTER);
  });

  it("clears every filter to any and leaves the order", () => {
    const calls: string[] = [];
    const built = rows({
      folder: {
        options: [{ value: "Bylaws", label: "Bylaws" }],
        value: "Bylaws",
        onChange: (value) => calls.push(`folder:${value}`),
      },
      kind: {
        options: [{ value: "pdf", label: "PDF" }],
        value: "pdf",
        onChange: (value) => calls.push(`kind:${value}`),
      },
      sort: { value: "newest", onChange: () => calls.push("sort") },
    });
    expect(filtersOn(built).map((row) => row.key)).toEqual(["folder", "kind"]);
    clearFilters(built);
    expect(calls).toEqual(["folder:null", "kind:null"]);
  });
});
