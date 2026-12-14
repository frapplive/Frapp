import { describe, expect, it } from "vitest";
import {
  BID_WORDS,
  FIRST_WEEK_MESSAGE,
  bidEmailFooter,
  classChannelName,
  maskRushEmail,
} from "./bid-words";

describe("classChannelName", () => {
  it("names a channel the way channel names are written", () => {
    expect(classChannelName("Spring 2027")).toBe("spring-2027");
    expect(classChannelName("  Alpha Β (Beta)! ")).toBe("alpha-β-beta");
    expect(classChannelName("!!!")).toBe("new-class");
    expect(classChannelName("  ")).toBe("new-class");
  });
});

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

  it("writes Paul's footer, promising a reply only when one reaches a brother", () => {
    expect(bidEmailFooter("Northfield", true)).toBe(
      "This bid comes from the brothers of Northfield. Questions? Reply to this email and a brother will get back to you.",
    );
    expect(bidEmailFooter("Northfield", false)).toBe(
      "This bid comes from the brothers of Northfield.",
    );
  });

  it("keeps Paul's first-week message", () => {
    expect(FIRST_WEEK_MESSAGE).toBe(
      "Welcome home. This week: add a photo, meet your new member educator, and come to chapter. Ask anything here.",
    );
  });
});

describe("BID_WORDS, the pages' lines", () => {
  it("names who extended it, with a date while it is open", () => {
    expect(
      BID_WORDS.extendedLine(
        "Dev Patel",
        "Recruitment chair",
        "2027-02-15T12:00:00Z",
      ),
    ).toBe("Dev Patel, Recruitment chair · open until February 15");
    expect(BID_WORDS.extendedLine("Dev Patel", "Recruitment chair", null)).toBe(
      "Dev Patel, Recruitment chair",
    );
    expect(BID_WORDS.classLine("Spring 2027", null)).toBe("Spring 2027 class");
  });

  it("says who marked a paper bid, with the day and time", () => {
    const line = BID_WORDS.markedBy("Dev Patel", "2027-02-10T21:14:00");
    expect(line).toMatch(
      /^Dev Patel marked your paper bid · February 10, 9:14\sPM$/,
    );
    expect(BID_WORDS.markedBy(null, null)).toBe(
      "Your paper bid was marked accepted",
    );
  });

  it("asks the extender to reopen by first name, with no contact details", () => {
    expect(BID_WORDS.askReopenHint("Dev Patel")).toMatch(/^Dev can reopen it/);
  });

  it("draws the # Rush card's lines", () => {
    expect(BID_WORDS.saidYes("Leo Park")).toBe("Leo Park said yes");
    expect(BID_WORDS.classCount("Spring 2027", 3, 5)).toBe(
      "Spring 2027 · 3 of 5",
    );
    expect(BID_WORDS.classCount(null, 3, 5)).toBe("3 of 5");
    expect(BID_WORDS.bidNightAddress("https://frapp.live/bid/")).toBe(
      "frapp.live/bid",
    );
  });
});
