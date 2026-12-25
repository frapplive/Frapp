import { describe, expect, it } from "vitest";
import {
  chapterInviteCount,
  councilNotice,
  councilReferenceHref,
  councilStarterLine,
} from "./council-review";

const NOW = Date.parse("2027-01-04T12:00:00.000Z");

describe("councilNotice", () => {
  it("says pending while the team hasn't answered, and asked once it wants more", () => {
    expect(councilNotice({ status: "waiting", decided_at: null }, NOW)).toBe(
      "pending",
    );
    expect(
      councilNotice(
        { status: "asked", decided_at: "2026-12-01T00:00:00.000Z" },
        NOW,
      ),
    ).toBe("asked");
  });

  it("says approved for a day, then nothing", () => {
    const approved = (decided_at: string | null) =>
      councilNotice({ status: "approved", decided_at }, NOW);
    expect(approved("2027-01-04T01:00:00.000Z")).toBe("approved");
    expect(approved("2027-01-03T11:59:00.000Z")).toBeNull();
    // Approved before anyone recorded when.
    expect(approved(null)).toBeNull();
  });

  it("says nothing before the council is read", () => {
    expect(councilNotice(undefined, NOW)).toBeNull();
  });
});

describe("councilReferenceHref", () => {
  it.each([
    ["@northfieldifc", "https://www.instagram.com/northfieldifc"],
    ["northfieldifc.org", "https://northfieldifc.org/"],
    ["https://northfield.edu/greek", "https://northfield.edu/greek"],
    ["dana@northfield.edu", "mailto:dana@northfield.edu"],
    ["dana?cc=x@northfield.edu", "mailto:dana%3Fcc%3Dx@northfield.edu"],
  ])("links %s", (typed, href) => {
    expect(councilReferenceHref(typed)).toBe(href);
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,hi",
    "ask the dean",
    "northfield",
    "https://frapp.live@evil.example",
    "",
  ])("leaves %j as text", (typed) => {
    expect(councilReferenceHref(typed)).toBeNull();
  });
});

describe("the review's lines", () => {
  it("names who started it by what is known", () => {
    expect(councilStarterLine("Jordan Reyes", "President")).toBe(
      "Jordan Reyes, President",
    );
    expect(councilStarterLine(null, "President")).toBe("President");
    expect(councilStarterLine(null, null)).toBeNull();
  });

  it("counts invites", () => {
    expect(chapterInviteCount(1)).toBe("1 chapter invite");
    expect(chapterInviteCount(21)).toBe("21 chapter invites");
  });
});
