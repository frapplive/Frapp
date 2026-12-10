import { describe, expect, it, vi } from "vitest";
import { reportFilterRows, reportPreviewState } from "./reports-report-model";
import type { ReportRun } from "./reports-settings";

const list = (over: Partial<ReportRun["events"]> = {}) => ({
  options: [{ value: "m1", label: "Alex Rivera" }],
  isPending: false,
  isError: false,
  retry: vi.fn(),
  ...over,
});

function run(over: Record<string, unknown> = {}): ReportRun {
  return {
    kind: "points",
    filters: {
      eventId: "",
      setEventId: vi.fn(),
      memberId: "",
      setMemberId: vi.fn(),
      pointsWindow: "all",
      setPointsWindow: vi.fn(),
      dates: "semester",
      setDates: vi.fn(),
      startDate: "",
      setStartDate: vi.fn(),
      endDate: "",
      setEndDate: vi.fn(),
    },
    events: list(),
    members: list(),
    usesDates: true,
    semesterUnavailable: false,
    customNeedsDate: false,
    generating: false,
    pdfPending: false,
    previewError: null,
    preview: null,
    ...over,
  } as unknown as ReportRun;
}

describe("one report's filters and preview (3F10, #7452)", () => {
  it("lists a kind's rows in order, the member list with All first", () => {
    const rows = reportFilterRows(run());
    expect(rows.map((row) => row.key)).toEqual(["member", "window", "dates"]);
    const member = rows[0]!;
    if (member.kind !== "pick") throw new Error("a picker");
    expect(member.picker.value).toBe("__all__");
    expect(member.picker.options[0]).toEqual({
      value: "__all__",
      label: "All members",
    });
  });

  it("sends nothing for All, and the id for a name", () => {
    const report = run();
    const [member] = reportFilterRows(report);
    if (member?.kind !== "pick") throw new Error("a picker");
    member.picker.onChange("__all__");
    member.picker.onChange("m1");
    expect(report.filters.setMemberId).toHaveBeenNthCalledWith(1, "");
    expect(report.filters.setMemberId).toHaveBeenNthCalledWith(2, "m1");
  });

  it("offers Retry in place of a list that didn't load", () => {
    const [row] = reportFilterRows(
      run({ kind: "attendance", events: list({ isError: true }) }),
    );
    expect(row?.kind).toBe("retry");
    expect(row?.meta).toMatch(/events/);
  });

  it("adds From and To, set in, for Custom, and drops This semester when there is none", () => {
    const report = run({
      kind: "service",
      semesterUnavailable: true,
      filters: { ...run().filters, dates: "custom", endDate: "2026-12-01" },
    });
    const rows = reportFilterRows(report);
    expect(rows.map((row) => row.key)).toEqual([
      "member",
      "dates",
      "from",
      "to",
    ]);
    const dates = rows[1]!;
    if (dates.kind !== "pick") throw new Error("a picker");
    expect(dates.picker.options.map((option) => option.value)).toEqual([
      "all",
      "custom",
    ]);
    const from = rows[2]!;
    if (from.kind !== "date") throw new Error("a date");
    expect(from.indented).toBe(true);
    expect(from.field).toMatchObject({ value: null, max: "2026-12-01" });
  });

  it("says what the preview holds: idle, nothing, or a failure with Try again unless held", () => {
    expect(reportPreviewState(run(), null)).toEqual({
      kind: "empty",
      line: expect.any(String),
    });
    expect(reportPreviewState(run({ preview: [{ a: 1 }] }), null).kind).toBe(
      "rows",
    );
    const failed = reportPreviewState(run({ previewError: "Nope" }), "Held");
    expect(failed).toMatchObject({
      kind: "failed",
      body: "Nope",
      retry: false,
    });
  });
});
