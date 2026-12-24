import { describe, expect, it } from "vitest";
import {
  ANY_FILTER,
  anyFilterRow,
  clearFilters,
  filterValueLabel,
  filtersOn,
  rangeFilterRow,
  type FilterRange,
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

describe("rangeFilterRow (#8922)", () => {
  const years = ["2018", "2019", "2020", "2022"].map((year) => ({
    value: year,
    label: year,
  }));
  function range(value: FilterRange, changes: Partial<FilterRange>[] = []) {
    return rangeFilterRow({
      key: "year",
      label: "Class year",
      anyLabel: "Any year",
      options: years,
      value,
      chip: (says) => `Class of ${says}`,
      onChange: (patch) => changes.push(patch),
    });
  }

  it("counts, reads and clears as one filter", () => {
    const changes: Partial<FilterRange>[] = [];
    const row = range({ from: "2018", to: "2022" }, changes);
    expect(filtersOn([row])).toEqual([row]);
    expect(filterValueLabel(row)).toBe("2018 to 2022");
    expect(row.chip).toBe("Class of 2018 to 2022");
    clearFilters([row]);
    expect(changes).toEqual([{ from: null, to: null }]);
  });

  it("says one year once, and an open end in words", () => {
    const says = (from: string | null, to: string | null) =>
      filterValueLabel(range({ from, to }));
    expect(says("2020", "2020")).toBe("2020");
    expect(says("2020", null)).toBe("2020 and later");
    expect(says(null, "2020")).toBe("2020 and earlier");
    expect(says(null, null)).toBe("Any year");
    expect(filtersOn([range({ from: null, to: null })])).toEqual([]);
  });

  it("offers each end only what keeps the range the right way round", () => {
    const labels = (row: FilterRow | undefined) =>
      row?.options.map((option) => option.label);
    const [from, to] = range({ from: "2019", to: "2020" }).ends!;
    expect(labels(from)).toEqual(["Any year", "2018", "2019", "2020"]);
    expect(labels(to)).toEqual(["Any year", "2019", "2020", "2022"]);
  });

  it("changes only the end that was picked", () => {
    const changes: Partial<FilterRange>[] = [];
    const [from, to] = range({ from: "2019", to: null }, changes).ends!;
    to.onChange("2022");
    from.onChange(ANY_FILTER);
    expect(changes).toEqual([{ to: "2022" }, { from: null }]);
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
        {
          value: "COGS 2120",
          label: "COGS 2120 · Cognitive Science",
          short: "COGS 2120",
        },
      ],
      anyValue: "any",
      value: "COGS 2120",
    });
    expect(filterValueLabel(course)).toBe("COGS 2120");
  });
});
