import { describe, expect, it } from "vitest";
import type { MessageFlagView } from "./flags";
import type { ChatMessage } from "./types";
import {
  cardLine,
  drawsNothing,
  messageLine,
  messageMarks,
} from "./message-marks";

const FLAG: MessageFlagView = {
  flag: "important",
  label: "Important",
  important: true,
  flaggedBy: "Sam",
};
const MARKED = {
  edited_at: "2026-12-28T12:00:00Z",
  is_pinned: true,
  is_deleted: false,
};

describe("messageMarks", () => {
  it("says a plain message has none", () => {
    const plain = { edited_at: null, is_pinned: false, is_deleted: false };
    expect(messageMarks(plain)).toEqual([]);
  });

  it("says Edited, Pinned, then the flag and whose it is", () => {
    expect(messageMarks(MARKED, FLAG)).toEqual([
      { says: "Edited" },
      { says: "Pinned" },
      { says: "Important · flagged by Sam", important: true },
    ]);
  });

  it("says nothing of a deleted one", () => {
    expect(messageMarks({ ...MARKED, is_deleted: true }, FLAG)).toEqual([]);
  });
});

it("stands one line for a card, and none for a message with words", () => {
  const line = (kind: string, content: string) =>
    cardLine({ kind, content } as ChatMessage);
  expect(line("poll", "")).toBe("Poll");
  expect(line("poll", "Bus or carpool?")).toBe("Bus or carpool?");
  expect(line("text", "see you there")).toBeNull();
});

describe("drawsNothing", () => {
  it.each([
    "",
    " \n",
    "---",
    "* * *",
    "#",
    "> #",
    "-",
    "1.",
    "```\n```",
    "#\n---",
  ])("is so of %j", (content) => expect(drawsNothing(content)).toBe(true));
  it.each(["a", "...", "--", "# a", "- a", "**", "#a", "👍", "a\n---"])(
    "isn't of %j",
    (content) => expect(drawsNothing(content)).toBe(false),
  );
});

describe("messageLine", () => {
  const words = { empty: false, card: false, noted: false, flag: FLAG };
  const says = (marks: { says: string }[]) => marks.map((mark) => mark.says);
  const three = ["Edited", "Pinned", "Important · flagged by Sam"];

  it("puts the marks after the words, or under a message with none", () => {
    const worded = messageLine(MARKED, { ...words, bubbles: false });
    expect(worded.drawsWords).toBe(true);
    expect(says(worded.marks.after)).toEqual(three);
    expect(worded.marks.under).toEqual([]);
    const bare = messageLine(MARKED, { ...words, empty: true, bubbles: false });
    expect(bare.drawsWords).toBe(false);
    expect(says(bare.marks.under)).toEqual(three);
    expect(bare.marks.after).toEqual([]);
  });

  it("draws only a card's note, and leaves the flag to a bubble's byline", () => {
    const card = { ...words, card: true, bubbles: true };
    expect(messageLine(MARKED, card).drawsWords).toBe(false);
    const noted = messageLine(MARKED, { ...card, noted: true });
    expect(noted.drawsWords).toBe(true);
    expect(says(noted.marks.after)).toEqual(["Edited", "Pinned"]);
  });

  it("says a deleted one is, and marks it with nothing", () => {
    expect(
      messageLine(
        { ...MARKED, is_deleted: true },
        { ...words, empty: true, bubbles: false },
      ),
    ).toEqual({ drawsWords: true, marks: { after: [], under: [] } });
  });
});
