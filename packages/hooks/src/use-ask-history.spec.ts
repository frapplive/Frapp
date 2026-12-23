import { describe, expect, it } from "vitest";
import { askHistoryRowMeta, groupAskHistory } from "./use-ask-history";

describe("groupAskHistory (#7369)", () => {
  // Friday, December 11, 10 AM, local.
  const NOW = new Date(2026, 11, 11, 10, 0);
  const at = (month: number, day: number, hour: number, minute = 0) => ({
    updatedAt: new Date(2026, month, day, hour, minute).toISOString(),
  });

  it("groups by the member's day: Today, Yesterday, a weekday, then the date", () => {
    const days = groupAskHistory(
      [
        at(11, 11, 0, 1), // just after midnight today
        at(11, 10, 23, 59), // a minute before midnight
        at(11, 5, 12), // Saturday, within the week
        at(11, 4, 12), // a week back: the date
        at(10, 18, 22),
      ],
      NOW,
    );
    expect(days.map((day) => day.label)).toEqual([
      "Today",
      "Yesterday",
      "Saturday",
      "Friday, December 4",
      "Wednesday, November 18",
    ]);
  });

  it("keeps rows of one day together, in their order", () => {
    const days = groupAskHistory(
      [
        { id: "a", ...at(11, 11, 9) },
        { id: "b", ...at(11, 11, 8) },
      ],
      NOW,
    );
    expect(days).toHaveLength(1);
    expect(days[0]!.rows.map((row) => row.id)).toEqual(["a", "b"]);
  });
});

describe("askHistoryRowMeta", () => {
  it("says when the thread was last asked in, and its questions", () => {
    const updatedAt = new Date(2026, 11, 11, 21, 34).toISOString();
    expect(askHistoryRowMeta({ updatedAt, questions: 6 })).toBe(
      "9:34 PM · 6 questions",
    );
  });
});
