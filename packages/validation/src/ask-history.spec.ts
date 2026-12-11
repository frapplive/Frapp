import { describe, expect, it } from "vitest";
import {
  ASK_HISTORY_TITLE_MAX_LENGTH,
  ASK_HISTORY_COPY,
  AskStreamEventSchema,
  askHistoryMadeKind,
  askHistoryTitle,
  filterAskHistory,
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
