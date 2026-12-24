import { describe, expect, it } from "vitest";
import { directoryFilterRows } from "./directory-filter-rows";
import { ANY_FILTER } from "./filter-rows";

const noop = () => {};
const one = [{ value: "x", label: "X" }];
const any = { options: one, value: null, onChange: noop };

function rows(
  overrides: Partial<Parameters<typeof directoryFilterRows>[0]> = {},
) {
  return directoryFilterRows({
    role: any,
    year: {
      label: "Graduating",
      options: [{ value: "2027", label: "2027" }],
      value: { from: null, to: null },
      chip: (says) => `Graduating ${says}`,
      onChange: noop,
    },
    alumni: null,
    pledgeClass: { label: "Line", ...any },
    status: { value: null, onChange: noop },
    phoneReach: { label: "Phone app", ...any },
    period: {
      options: [{ value: "semester", label: "This semester" }],
      value: "semester",
      onChange: noop,
    },
    ...overrides,
  });
}

describe("directoryFilterRows (#5739)", () => {
  it("lists the Directory's rows in one order, with one set of words, on both apps", () => {
    const all = rows();
    expect(all.map((r) => r.label)).toEqual([
      "Role",
      "Line",
      "Graduating",
      "Status",
      "Phone app",
      "Period",
    ]);
    expect(all.map((r) => r.options[0]?.label)).toEqual([
      "Any role",
      "Any",
      "Any year",
      "Any status",
      "Any",
      "This semester",
    ]);
    expect(all.filter((r) => r.isSort).map((r) => r.key)).toEqual(["period"]);
  });

  it("leads alumni with their years, then where they are and what they studied (#8922)", () => {
    const alumni = rows({ alumni: { city: any, company: any, major: any } });
    expect(alumni.map((r) => r.key)).toEqual([
      "year",
      "city",
      "company",
      "major",
      "role",
      "class",
      "status",
      "phone-reach",
      "period",
    ]);
  });

  it("leaves out a filter with nothing to offer", () => {
    const none = { options: [], value: null, onChange: noop };
    const sparse = rows({
      year: {
        label: "Class year",
        options: [],
        value: { from: null, to: null },
        chip: String,
        onChange: noop,
      },
      alumni: { city: none, company: any, major: none },
      pledgeClass: { label: "Line", ...none },
      phoneReach: null,
      period: null,
    });
    expect(sparse.map((r) => r.key)).toEqual(["company", "role", "status"]);
  });

  it("maps a row's any value to null for the app's state", () => {
    const picks: (string | null)[] = [];
    const [role] = rows({
      role: { options: one, value: "x", onChange: (v) => picks.push(v) },
    });
    expect(role!.value).toBe("x");
    role!.onChange(ANY_FILTER);
    expect(picks).toEqual([null]);
  });
});
