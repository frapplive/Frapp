import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  alumniFilterOptions,
  effectiveAlumniFilter,
  filterAlumni,
  NO_ALUMNI_FILTER,
  useAlumniFilters,
  type AlumniFilter,
} from "./alumni-filter-rows";
import { ANY_FILTER, clearFilters } from "./filter-rows";

const alumni = [
  {
    id: "a",
    graduation_year: 2018,
    current_city: "Austin",
    current_company: "Acme",
  },
  {
    id: "b",
    graduation_year: 2020,
    current_city: "austin ",
    current_company: null,
  },
  {
    id: "c",
    graduation_year: 2018,
    current_city: "St. Louis",
    current_company: "Globex",
  },
  { id: "d", graduation_year: null, current_city: "St Louis" },
  {
    id: "e",
    graduation_year: 2020,
    current_city: "Austin",
    current_company: "",
  },
];

describe("alumniFilterOptions", () => {
  it("offers each year once, newest first", () => {
    expect(alumniFilterOptions(alumni).year.map((o) => o.label)).toEqual([
      "2020",
      "2018",
    ]);
  });

  it("folds spellings of one place into one option under the most used", () => {
    expect(alumniFilterOptions(alumni).city).toEqual([
      { value: "austin", label: "Austin" },
      { value: "st louis", label: "St. Louis" },
    ]);
  });

  it("skips blank and missing values", () => {
    expect(alumniFilterOptions(alumni).company.map((o) => o.label)).toEqual([
      "Acme",
      "Globex",
    ]);
  });
});

describe("filterAlumni", () => {
  it("narrows by every pick together, ignoring case and punctuation", () => {
    const ids = (filter: AlumniFilter) =>
      filterAlumni(alumni, filter).map((a) => a.id);
    expect(ids({ ...NO_ALUMNI_FILTER, city: "austin" })).toEqual([
      "a",
      "b",
      "e",
    ]);
    expect(ids({ ...NO_ALUMNI_FILTER, city: "st louis" })).toEqual(["c", "d"]);
    expect(ids({ year: "2018", city: "austin", company: null })).toEqual(["a"]);
    expect(ids(NO_ALUMNI_FILTER)).toHaveLength(5);
  });
});

describe("effectiveAlumniFilter", () => {
  it("drops a pick that no longer has an option", () => {
    const options = alumniFilterOptions(alumni);
    expect(
      effectiveAlumniFilter(
        { year: "1999", city: "austin", company: "initech" },
        options,
      ),
    ).toEqual({ year: null, city: "austin", company: null });
  });
});

describe("useAlumniFilters", () => {
  const pick = (
    result: { current: ReturnType<typeof useAlumniFilters> },
    key: string,
    label: string,
  ) => {
    const row = result.current.rows.find((r) => r.key === key)!;
    act(() => row.onChange(row.options.find((o) => o.label === label)!.value));
  };

  it("lists Graduation year, City, Company, leaving out a row with nothing", () => {
    const { result } = renderHook(() => useAlumniFilters(alumni));
    expect(result.current.rows.map((r) => r.label)).toEqual([
      "Graduation year",
      "City",
      "Company",
    ]);
    expect(result.current.rows[0]?.options[0]).toEqual({
      value: ANY_FILTER,
      label: "Any year",
    });
    const bare = renderHook(() =>
      useAlumniFilters(alumni.map((a) => ({ ...a, current_company: null }))),
    );
    expect(bare.result.current.rows.map((r) => r.key)).toEqual([
      "year",
      "city",
    ]);
  });

  it("narrows on each pick, counts them, and clears through Clear all's one write per row", () => {
    const { result } = renderHook(() => useAlumniFilters(alumni));
    pick(result, "city", "Austin");
    pick(result, "year", "2018");
    expect(result.current.on).toBe(2);
    expect(result.current.alumni.map((a) => a.id)).toEqual(["a"]);

    act(() => clearFilters(result.current.rows));
    expect(result.current.on).toBe(0);
    expect(result.current.alumni).toHaveLength(5);
  });

  it("reads a pick whose option is gone as off", () => {
    const { result, rerender } = renderHook(
      ({ list }) => useAlumniFilters(list),
      { initialProps: { list: alumni as readonly (typeof alumni)[number][] } },
    );
    pick(result, "company", "Globex");
    expect(result.current.on).toBe(1);
    rerender({ list: alumni.filter((a) => a.id !== "c") });
    expect(result.current.on).toBe(0);
    expect(result.current.alumni).toHaveLength(4);
  });

  it("lists nothing while the read is pending", () => {
    const { result } = renderHook(() => useAlumniFilters(undefined));
    expect(result.current.rows).toEqual([]);
    expect(result.current.alumni).toEqual([]);
  });
});
