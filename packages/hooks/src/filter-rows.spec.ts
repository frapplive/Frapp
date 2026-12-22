import { describe, expect, it } from "vitest";
import {
  ANY_FILTER,
  anyFilterRow,
  clearFilters,
  filterValueLabel,
  filtersOn,
  type FilterRow,
} from "./filter-rows";

function row(
  overrides: Partial<FilterRow> & { changes?: string[] } = {},
): FilterRow {
  const { changes = [], ...rest } = overrides;
  return {
    key: "status",
    label: "Status",
    options: [
      { value: "any", label: "Any status" },
      { value: "active", label: "Active" },
      { value: "pending", label: "Pending" },
    ],
    value: "any",
    anyValue: "any",
    onChange: (value) => changes.push(value),
    ...rest,
  };
}

describe("anyFilterRow", () => {
  it("leads with the any row and maps it to and from null", () => {
    const changes: (string | null)[] = [];
    const filter = anyFilterRow({
      key: "role",
      label: "Role",
      anyLabel: "Any role",
      options: [{ value: "r1", label: "Treasurer" }],
      value: null,
      onChange: (value) => changes.push(value),
    });
    expect(filter.options[0]).toEqual({ value: ANY_FILTER, label: "Any role" });
    expect(filter.value).toBe(ANY_FILTER);
    expect(filter.anyValue).toBe(ANY_FILTER);
    filter.onChange("r1");
    filter.onChange(ANY_FILTER);
    expect(changes).toEqual(["r1", null]);
  });
});

describe("filtersOn and clearFilters", () => {
  it("counts a filter off its any value, never a sort", () => {
    const status = row({ value: "active" });
    const idle = row({ key: "idle" });
    const sort = row({ key: "sort", value: "active", isSort: true });
    expect(filtersOn([status, idle, sort])).toEqual([status]);
  });

  it("puts only the filters that are on back to any, leaving the sort", () => {
    const statusChanges: string[] = [];
    const sortChanges: string[] = [];
    clearFilters([
      row({ value: "active", changes: statusChanges }),
      row({ key: "idle", changes: [] }),
      row({
        key: "sort",
        value: "pending",
        isSort: true,
        changes: sortChanges,
      }),
    ]);
    expect(statusChanges).toEqual(["any"]);
    expect(sortChanges).toEqual([]);
  });
});

describe("filterValueLabel", () => {
  it("names the current option, or nothing for a value no option has", () => {
    expect(filterValueLabel(row({ value: "pending" }))).toBe("Pending");
    expect(filterValueLabel(row({ value: "gone" }))).toBe("");
  });

  it("reads an option's short label once it is picked, when it has one", () => {
    const course = row({
      options: [
        { value: "any", label: "Any course" },
        { value: "COGS 2120", label: "COGS 2120 · Cognitive Science", short: "COGS 2120" },
      ],
      anyValue: "any",
      value: "COGS 2120",
    });
    expect(filterValueLabel(course)).toBe("COGS 2120");
  });
});
