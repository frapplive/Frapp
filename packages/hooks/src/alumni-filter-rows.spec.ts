import { describe, expect, it } from "vitest";
import {
  alumniFilterOptions,
  alumniFilterRows,
  alumniFiltersOn,
  effectiveAlumniFilter,
  filterAlumni,
  NO_ALUMNI_FILTER,
  type AlumniFilter,
} from "./alumni-filter-rows";
import { ANY_FILTER, clearFilters, filtersOn } from "./filter-rows";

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

describe("alumniFilterRows", () => {
  it("lists Graduation year, City, Company, leaving out a row with nothing", () => {
    const options = alumniFilterOptions(alumni);
    const rows = alumniFilterRows({
      options,
      filter: NO_ALUMNI_FILTER,
      onChange: () => {},
    });
    expect(rows.map((r) => r.label)).toEqual([
      "Graduation year",
      "City",
      "Company",
    ]);
    expect(rows[0]?.options[0]).toEqual({
      value: ANY_FILTER,
      label: "Any year",
    });
    expect(
      alumniFilterRows({
        options: { ...options, company: [] },
        filter: NO_ALUMNI_FILTER,
        onChange: () => {},
      }).map((r) => r.key),
    ).toEqual(["year", "city"]);
  });

  it("clears every pick through Clear all's one write per row", () => {
    let state: AlumniFilter = { year: "2018", city: "austin", company: null };
    const rows = alumniFilterRows({
      options: alumniFilterOptions(alumni),
      filter: state,
      onChange: (patch) => {
        state = { ...state, ...patch };
      },
    });
    expect(filtersOn(rows)).toHaveLength(2);
    expect(alumniFiltersOn(state)).toBe(2);
    clearFilters(rows);
    expect(state).toEqual(NO_ALUMNI_FILTER);
  });
});
