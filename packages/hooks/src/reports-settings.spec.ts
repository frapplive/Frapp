import { describe, expect, it } from "vitest";
import {
  flattenReportRow,
  reportKindFrom,
  reportMemberOptions,
  reportPreviewColumns,
  reportRowsOf,
  reportRowsToTsv,
  reportRowsToXlsx,
  reportTruncationSummary,
  reportsAccess,
} from "./reports-settings";

const on = () => true;
const off = () => false;

describe("Chapter › Reports and data (3F10, #7452)", () => {
  it("lists the reports for reports:export while Reports is on", () => {
    expect(reportsAccess(["reports:export"], on).exports).toBe(true);
    expect(reportsAccess(["reports:export"], off).exports).toBe(false);
    // The chapter isn't read yet: nothing gated is listed.
    expect(reportsAccess(["reports:export"], undefined).exports).toBe(false);
    expect(reportsAccess(["members:view"], on).exports).toBe(false);
  });

  it("reads analytics with config view and changes it with manage", () => {
    expect(reportsAccess(["chapter-config:view"], on).analytics).toEqual({
      reads: true,
      manages: false,
    });
    expect(reportsAccess(["*"], on).analytics).toEqual({
      reads: true,
      manages: true,
    });
  });

  it("opens a report by its key and nothing else", () => {
    expect(reportKindFrom("service")).toBe("service");
    expect(reportKindFrom("ledger")).toBeUndefined();
    expect(reportKindFrom(undefined)).toBeUndefined();
  });

  it("reads rows from any of the routes' shapes", () => {
    expect(reportRowsOf([{ a: 1 }])).toEqual([{ a: 1 }]);
    expect(reportRowsOf({ rows: [{ a: 1 }] })).toEqual([{ a: 1 }]);
    expect(reportRowsOf({ entries: [{ b: 2 }] })).toEqual([{ b: 2 }]);
    expect(reportRowsOf(null)).toEqual([]);
  });

  it("flattens nested keys, and keeps first-seen column order", () => {
    expect(
      flattenReportRow({ name: "Alex", points: { total: 4 }, tags: ["a"] }),
    ).toEqual({ name: "Alex", "points.total": "4", tags: '["a"]' });
    expect(
      reportPreviewColumns([{ name: "A" }, { name: "B", role: "Member" }]),
    ).toEqual(["name", "role"]);
  });

  it("prefers the server's note over the row cap", () => {
    expect(
      reportTruncationSummary({
        truncated: true,
        rowLimit: 5000,
        note: "balances were summed from a partial read",
      }),
    ).toBe("Balances were summed from a partial read.");
    expect(
      reportTruncationSummary({ truncated: true, rowLimit: 5000, note: null }),
    ).toBe("Capped at 5,000 rows.");
  });

  it("names a member with their email beside", () => {
    expect(
      reportMemberOptions([
        { user_id: "u1", display_name: "Alex Kim", email: "alex@example.com" },
      ] as never),
    ).toEqual([{ value: "u1", label: "Alex Kim (alex@example.com)" }]);
    // Apple's hidden address says nothing to the officer reading it (#8922).
    expect(
      reportMemberOptions([
        {
          user_id: "u1",
          display_name: "Alex Kim",
          email: "x1@privaterelay.appleid.com",
        },
      ] as never),
    ).toEqual([{ value: "u1", label: "Alex Kim" }]);
  });

  it("copies rows for a sheet with formulas made inert", () => {
    expect(reportRowsToTsv([{ name: "=SUM(A1)", note: "a\tb" }])).toBe(
      "name\tnote\n'=SUM(A1)\ta b",
    );
  });

  it("types a workbook's column only when every cell agrees", () => {
    const grid = reportRowsToXlsx([
      { hours: "2", when: "2026-01-02", who: "Alex" },
      { hours: "3.5", when: "2026-01-03", who: "Sam" },
    ]);
    expect(grid[1]![0]).toMatchObject({ value: 2, type: Number });
    expect(grid[1]![1]).toMatchObject({ format: "yyyy-mm-dd" });
    expect(grid[1]![2]).toMatchObject({ value: "Alex", type: String });
  });
});
