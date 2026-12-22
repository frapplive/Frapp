import { describe, expect, it } from "vitest";
import { localWeekStart, standingPlace } from "./activity-standing";

describe("localWeekStart", () => {
  it("is the last Sunday at local midnight", () => {
    // Thursday 12 November 2026, mid-afternoon local time.
    const start = localWeekStart(new Date(2026, 10, 12, 15, 30));
    expect([start.getFullYear(), start.getMonth(), start.getDate()]).toEqual([
      2026, 10, 8,
    ]);
    expect(start.getHours()).toBe(0);
  });

  it("is today on a Sunday", () => {
    expect(localWeekStart(new Date(2026, 10, 8, 9)).getDate()).toBe(8);
  });
});

describe("standingPlace (#5579)", () => {
  it("says a place held alone with its board", () => {
    expect(standingPlace({ total: 42, rank: 3, tied: 1, ranked: 23 })).toEqual({
      place: "#3",
      of: "of 23",
      tied: null,
      text: "#3 of 23",
      spoken: "ranked 3 of 23",
    });
  });

  it("says a tie once beside the place", () => {
    expect(
      standingPlace({ total: 42, rank: 3, tied: 11, ranked: 23 }),
    ).toMatchObject({
      tied: "11 tied",
      text: "#3 of 23 · 11 tied",
      spoken: "ranked 3 of 23, tied with 10 others",
    });
  });

  it("places nobody at 0 or off the board", () => {
    expect(
      standingPlace({ total: 0, rank: 1, tied: 40, ranked: 40 }),
    ).toBeNull();
    expect(
      standingPlace({ total: 0, rank: null, tied: 0, ranked: 40 }),
    ).toBeNull();
    expect(
      standingPlace({ total: -5, rank: 40, tied: 1, ranked: 40 }),
    ).toBeNull();
  });

  it("reads an API from before ties as holding the place alone", () => {
    // No `tied` at all, as an API from before #5579 answers.
    expect(standingPlace({ total: 5, rank: 2, ranked: 9 })?.text).toBe(
      "#2 of 9",
    );
  });
});
