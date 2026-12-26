import { describe, expect, it } from "vitest";
import type { AskSource } from "./ask";
import { askSourceChip, askSourceSaid } from "./ask-source-chip";

const CHAT: AskSource = {
  id: "s1",
  kind: "chat",
  title: "#general",
  detail: null,
  date: "2026-11-09T12:00:00.000Z",
  target: null,
};

describe("askSourceChip", () => {
  it("says whose message it is and when, for a chat source that names its author", () => {
    const source = { ...CHAT, author: "Ana Ruiz" };
    const chip = askSourceChip(source, undefined, new Date(2027, 0, 5));
    expect(chip.name).toBe("Ana Ruiz in #general");
    expect(chip.when).toBe("November 9, 2026");
    expect(chip.meta).toContain("November 9, 2026");
    expect(askSourceChip(source, undefined, new Date(2026, 11, 5)).when).toBe(
      "November 9",
    );
  });

  it("reads as the title alone without an author, or with a blank one", () => {
    expect(askSourceChip(CHAT).name).toBe("#general");
    expect(askSourceChip({ ...CHAT, author: "  " }).name).toBe("#general");
    expect(askSourceChip({ ...CHAT, author: null }).name).toBe("#general");
  });

  it("says which part of it, and no day for what was read just now", () => {
    expect(
      askSourceChip({ ...CHAT, detail: "New business", date: null }),
    ).toMatchObject({ part: "New business", when: null });
  });
});

describe("askSourceSaid", () => {
  const cites = [
    { source: 1, at: 4, quote: "Elsewhere" },
    { source: 0, at: 9, quote: " I have the room " },
  ];

  it("says the words an answer found in a message", () => {
    expect(askSourceSaid({ author: "Ana Ruiz" }, 0, cites)).toBe(
      "I have the room",
    );
  });

  it("says nothing for what isn't a message, or one it didn't quote", () => {
    expect(askSourceSaid({ author: null }, 0, cites)).toBeNull();
    expect(askSourceSaid({ author: "Ana Ruiz" }, 2, cites)).toBeNull();
  });
});
