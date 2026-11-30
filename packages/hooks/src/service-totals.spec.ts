import { describe, expect, it } from "vitest";
import { ownServiceStats, ownServiceTotals } from "./service-totals";

const entry = (status: string, date: string, duration_minutes: number) => ({
  status,
  date,
  duration_minutes,
});

describe("ownServiceTotals", () => {
  const entries = [
    entry("APPROVED", "2026-08-20", 90),
    entry("APPROVED", "2026-08-01", 60),
    entry("PENDING", "2026-09-01", 45),
    entry("REJECTED", "2026-09-02", 600),
  ];

  it("counts approved time only, with pending beside it", () => {
    expect(ownServiceTotals(entries, null)).toEqual({
      semesterMinutes: 150,
      allTimeMinutes: 150,
      pendingMinutes: 45,
      pendingCount: 1,
    });
  });

  it("counts this semester from its first day, inclusive", () => {
    expect(ownServiceTotals(entries, "2026-08-20").semesterMinutes).toBe(90);
    expect(ownServiceTotals(entries, "2026-08-21").semesterMinutes).toBe(0);
  });

  it("leaves this semester unknown rather than guessing", () => {
    expect(ownServiceTotals(entries, undefined).semesterMinutes).toBeNull();
  });
});

describe("ownServiceStats", () => {
  const totals = {
    semesterMinutes: 90,
    allTimeMinutes: 150,
    pendingMinutes: 45,
    pendingCount: 1,
  };

  it("words the three figures in the shared duration format", () => {
    expect(
      ownServiceStats(totals, { ready: true, semesterUnreadable: false }).map(
        (stat) => [stat.label, stat.value, stat.detail],
      ),
    ).toEqual([
      ["This semester", "1h 30m", "approved"],
      ["All time", "2h 30m", "approved"],
      ["Pending", "45m", "1 entry"],
    ]);
  });

  it("says nothing while the entries load", () => {
    const stats = ownServiceStats(totals, {
      ready: false,
      semesterUnreadable: false,
    });
    expect(stats.every((stat) => stat.value === null)).toBe(true);
    expect(stats.every((stat) => stat.detail === null)).toBe(true);
  });

  it("names a semester that couldn't load rather than reading 0", () => {
    const [semester] = ownServiceStats(
      { ...totals, semesterMinutes: null },
      { ready: true, semesterUnreadable: true },
    );
    expect(semester).toMatchObject({ value: null, detail: "Couldn't load" });
  });
});
