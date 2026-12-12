import { describe, expect, it } from "vitest";
import { JOIN_WORDS, joinShortDate } from "./join-words";
import { MINIMUM_AGE } from "./legal";

describe("JOIN_WORDS", () => {
  it("names the sharer by first name in the title and in full on the line", () => {
    expect(JOIN_WORDS.liveTitle("Marcus H.")).toBe("Marcus saved you a seat.");
    expect(
      JOIN_WORDS.sharerLine("Marcus H.", "Treasurer", "2026-11-28T15:00:00Z"),
    ).toBe("Marcus H., Treasurer · November 28");
    expect(JOIN_WORDS.sharerLine("Marcus H.", null, null)).toBe("Marcus H.");
  });

  it("tells the house's counts as the boards do", () => {
    expect(JOIN_WORDS.homeLine(30, 47)).toBe(
      "30 of 47 are home. Your room is by the door.",
    );
    expect(JOIN_WORDS.homeCount(31, 47)).toBe("31 of 47 are home.");
    expect(JOIN_WORDS.classLine("Spring 2027", 3, 5)).toBe(
      "Spring 2027 class · 3 of 5 have moved in",
    );
  });

  it("gives a dead link a way to ask, with or without a sharer", () => {
    expect(JOIN_WORDS.textSharer("Marcus H.")).toBe("Text Marcus");
    expect(JOIN_WORDS.textSharer(null)).toBe("Ask for a new link");
    expect(JOIN_WORDS.expiredLine("Marcus H.")).toBe(
      "Your room is still here. Marcus can send a fresh link.",
    );
    expect(JOIN_WORDS.askText("Northfield")).toBe(
      "Can you send me a new Northfield link?",
    );
  });

  it("speaks to a member and to an account with no chapter by first name", () => {
    expect(JOIN_WORDS.memberTitle("Jordan")).toBe("Your room is here, Jordan.");
    expect(JOIN_WORDS.noChapterTitle(null)).toBe("No room yet.");
    expect(JOIN_WORDS.doorTitle("Jordan")).toBe("You're in, Jordan.");
    expect(JOIN_WORDS.movedIn("Jordan Reyes")).toBe("Jordan Reyes moved in");
  });

  it("counts members in the singular too", () => {
    expect(JOIN_WORDS.chapterLine("Northfield", 1)).toBe(
      "From Northfield · 1 member",
    );
    expect(JOIN_WORDS.chapterLine("Northfield", 47)).toBe(
      "From Northfield · 47 members",
    );
  });

  it("tells a member when they moved in and on which floor", () => {
    expect(JOIN_WORDS.memberLine("2026-11-30T15:00:00Z", "Fall 2026")).toBe(
      "Member since November 30 · Fall 2026 class",
    );
    expect(JOIN_WORDS.memberLine(null, null)).toBe("");
  });

  it("reads the Terms line in Paul's words, with the age it confirms", () => {
    const { lead, terms, middle, privacy, tail } = JOIN_WORDS.terms;
    expect(`${lead}${terms}${middle}${privacy}${tail}`).toBe(
      `By continuing, you agree to Frapp's Terms and Privacy Policy and confirm you're ${MINIMUM_AGE} or older.`,
    );
  });

  it("reads a bad date as no date", () => {
    expect(joinShortDate("not a date")).toBe("");
  });
});

describe("JOIN_WORDS notifications (the phone's step)", () => {
  it("puts the chapter on the lock screen, and names what arrives without inventing anyone", () => {
    expect(JOIN_WORDS.notifyTitle("Northfield")).toBe("Northfield, on your lock screen");
    const samples = JOIN_WORDS.notifySamples("Northfield");
    expect(samples).toHaveLength(3);
    expect(samples[0].title).toBe("Northfield");
    expect(JOIN_WORDS.stepOf(2, 2)).toBe("Step 2 of 2");
  });
});
