import { describe, expect, it } from "vitest";
import {
  ASK_HISTORY_TITLE_MAX_LENGTH,
  AskStreamEventSchema,
  askHistoryTitle,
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
