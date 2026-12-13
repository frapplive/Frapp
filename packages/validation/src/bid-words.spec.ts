import { describe, expect, it } from "vitest";
import {
  BID_EMAIL_FOOTER_PLACEHOLDER,
  BID_WORDS,
  FIRST_WEEK_PLACEHOLDER,
  maskRushEmail,
} from "./bid-words";

describe("maskRushEmail", () => {
  it("keeps the first letter and the whole domain", () => {
    expect(maskRushEmail("Leo.Park@State.edu")).toBe("l•••@state.edu");
    expect(maskRushEmail("  x@a.io ")).toBe("x•••@a.io");
  });

  it("answers null for nothing or something that isn't an address", () => {
    expect(maskRushEmail(null)).toBeNull();
    expect(maskRushEmail("")).toBeNull();
    expect(maskRushEmail("@state.edu")).toBeNull();
    expect(maskRushEmail("nobody")).toBeNull();
  });
});

describe("BID_WORDS", () => {
  it("says the email's lines with and without a class", () => {
    expect(BID_WORDS.emailSubject("Northfield")).toBe(
      "Northfield is offering you a bid",
    );
    expect(BID_WORDS.emailLine("Leo", "Spring 2027")).toBe(
      "Leo, the brothers you met at rush saved you a room in the Spring 2027 class.",
    );
    expect(BID_WORDS.emailLine(null, null)).toBe(
      "The brothers you met at rush saved you a room.",
    );
    expect(BID_WORDS.openUntil("2026-12-20T17:00:00Z", "Dev Shah")).toBe(
      "Open until December 20 · Dev",
    );
  });

  it("names the extender by first name only", () => {
    expect(BID_WORDS.askReopen("Dev Shah")).toBe("Ask Dev to reopen");
    expect(BID_WORDS.closedLine("Dev Shah")).toBe(
      "Your room is still here. Dev can reopen it.",
    );
    expect(BID_WORDS.noteLabel("Dev Shah")).toBe("Note to Dev (optional)");
    expect(BID_WORDS.sayNoLine(null)).toBe(
      "The chapter will see your answer. A note is up to you.",
    );
  });

  it("counts the class and writes the # Rush card", () => {
    expect(BID_WORDS.classYes(4, 12, "Spring 2027")).toBe(
      "4 of 12 in Spring 2027 have said yes.",
    );
    expect(BID_WORDS.classYes(1, 1, null)).toBe("1 of 1 has said yes.");
    expect(BID_WORDS.rushCard("Leo Park", "Spring 2027", 4, 12)).toBe(
      "Leo Park said yes · Spring 2027 · 4 of 12",
    );
    expect(BID_WORDS.rushCard("Leo Park", null, 1, 3)).toBe(
      "Leo Park said yes · 1 of 3",
    );
  });

  it("keeps Paul's words as visible placeholders until he writes them", () => {
    expect(BID_EMAIL_FOOTER_PLACEHOLDER).toBe("[Footer in Paul's words]");
    expect(FIRST_WEEK_PLACEHOLDER).toMatch(/^\[.*\]$/);
  });
});
