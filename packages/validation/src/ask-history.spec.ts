import { describe, expect, it } from "vitest";
import {
  ASK_HISTORY_TITLE_MAX_LENGTH,
  ASK_HISTORY_COPY,
  AskStreamEventSchema,
  askHistoryMadeKind,
  askHistoryTitle,
  filterAskHistory,
  groupAskHistory,
  parseAskStreamEvent,
} from "./index";

describe("askHistoryTitle", () => {
  it("keeps a short question as it is, on one line", () => {
    expect(askHistoryTitle("  When are\n dues due?  ")).toBe(
      "When are dues due?",
    );
  });

  it("cuts a long question at a word boundary, with an ellipsis", () => {
    const title = askHistoryTitle(
      "What did we decide at the last chapter meeting about the spring formal budget and the venue deposit?",
    );
    expect(title.length).toBeLessThanOrEqual(ASK_HISTORY_TITLE_MAX_LENGTH);
    expect(title.endsWith("…")).toBe(true);
    expect(title).toBe(
      "What did we decide at the last chapter meeting about the…",
    );
  });

  it("cuts one very long word where it stands", () => {
    const title = askHistoryTitle("x".repeat(200));
    expect(title).toBe(`${"x".repeat(ASK_HISTORY_TITLE_MAX_LENGTH - 1)}…`);
  });
});

describe("askHistoryTitle and emoji", () => {
  it("never splits an emoji in half", () => {
    const title = askHistoryTitle("x" + "😀".repeat(80));
    expect(title.endsWith("…")).toBe(true);
    expect(/[\uD800-\uDBFF]…$/.test(title)).toBe(false);
    expect(title.length).toBeLessThanOrEqual(ASK_HISTORY_TITLE_MAX_LENGTH);
  });
});

describe("the conversation event", () => {
  it("parses, and a reader that predates it would skip an unknown type", () => {
    const frame = { v: 1, type: "conversation", id: "c", title: "T" };
    expect(AskStreamEventSchema.safeParse(frame).success).toBe(true);
    expect(
      parseAskStreamEvent(JSON.stringify({ ...frame, type: "nope" })),
    ).toBeNull();
  });
});

describe("History's rows (#7369)", () => {
  // Local times, so the day boundaries are the member's.
  const NOW = new Date(2026, 11, 11, 10, 0); // Friday, December 11
  const at = (month: number, day: number, hour: number, minute = 0) => ({
    last_opened_at: new Date(2026, month, day, hour, minute).toISOString(),
  });

  it("groups by the member's day: Today, Yesterday, a weekday, then the date", () => {
    const days = groupAskHistory(
      [
        at(11, 11, 0, 1), // just after midnight today
        at(11, 10, 23, 59), // a minute before midnight
        at(11, 5, 12), // Saturday, within the week
        at(11, 4, 12), // seven days back: the date
        at(10, 18, 22),
      ],
      NOW,
      "en-US",
    );
    expect(days.map((day) => day.label)).toEqual([
      "Today",
      "Yesterday",
      "Saturday",
      "Friday, December 4",
      "Wednesday, November 18",
    ]);
    expect(days.every((day) => day.rows.length === 1)).toBe(true);
  });

  it("names the year of a date in another year", () => {
    const [day] = groupAskHistory([at(-1, 20, 12)], NOW, "en-US");
    expect(day.label).toBe("Saturday, December 20, 2025");
  });

  it("keeps rows of one day together, in their order", () => {
    const days = groupAskHistory(
      [
        { id: "a", ...at(11, 11, 9) },
        { id: "b", ...at(11, 11, 8) },
      ],
      NOW,
      "en-US",
    );
    expect(days).toHaveLength(1);
    expect(days[0].rows.map((row) => row.id)).toEqual(["a", "b"]);
  });

  it("finds a chat by every word of its name", () => {
    const rows = [
      { title: "Make a task for Jordan to book the formal bus" },
      { title: "Who still owes service hours" },
    ];
    expect(filterAskHistory(rows, "BUS formal")).toEqual([rows[0]]);
    expect(filterAskHistory(rows, "  ")).toEqual(rows);
    expect(filterAskHistory(rows, "zebra")).toEqual([]);
  });

  it("names a suggestion's kind as the symbol it shows, or none", () => {
    expect(askHistoryMadeKind("new_event")).toBe("event");
    expect(askHistoryMadeKind("event")).toBe("event");
    expect(askHistoryMadeKind("task")).toBe("task");
    expect(askHistoryMadeKind("points")).toBe("points");
    expect(askHistoryMadeKind("something_new")).toBeNull();
  });

  it("counts questions in the row's words", () => {
    expect(ASK_HISTORY_COPY.rowMeta("9:34 PM", 1)).toBe("9:34 PM · 1 question");
    expect(ASK_HISTORY_COPY.rowMeta("9:34 PM", 6)).toBe(
      "9:34 PM · 6 questions",
    );
  });
});
