import { describe, expect, it } from "vitest";
import {
  COUNCIL_CHECK_IN_WORDS as WORDS,
  councilCheckInUnmet,
  councilScreenPollMs,
  councilScreenState,
  NEW_COUNCIL_CHECK_IN,
  NO_COUNCIL_ROLE,
  type CouncilScreen,
} from "./council-check-in";

const screen = (code: CouncilScreen["code"]): CouncilScreen => ({
  council: {
    id: "c",
    name: "Interfraternity Council",
    mark_text: "IFC",
    color: "#3E7BD6",
  },
  name: "Hazing prevention",
  open: code !== null,
  code,
  people: 0,
  chapters: [],
});
const CODE = {
  url: "https://x.test/c",
  rotates_in_ms: 10_000,
  window_ms: 30_000,
};

describe("the big screen (#8909)", () => {
  it("keeps its code through a failed read, until the code stops working", () => {
    const open = screen(CODE);
    const failed = (after: number) =>
      councilScreenState(open, { readAt: 1_000, failedAt: 1_000 + after });
    expect(councilScreenState(open, { readAt: 1_000, failedAt: 0 })).toBe(
      "code",
    );
    // The next window takes this code too.
    expect(failed(40_000)).toBe("code");
    expect(failed(40_001)).toBe("offline");
  });

  it("says check-in is closed when there is no code", () => {
    expect(councilScreenState(screen(null), { readAt: 1, failedAt: 0 })).toBe(
      "closed",
    );
  });

  it("reads again just after the code changes, and never in a tight loop", () => {
    expect(councilScreenPollMs(screen(CODE))).toBe(4_000);
    expect(councilScreenPollMs(screen({ ...CODE, rotates_in_ms: 1_000 }))).toBe(
      1_150,
    );
    expect(councilScreenPollMs(screen({ ...CODE, rotates_in_ms: 1 }))).toBe(
      500,
    );
    expect(councilScreenPollMs(undefined)).toBe(10_000);
  });
});

describe("the short form", () => {
  it("asks for a name, a chapter, and a role only when the event does", () => {
    const named = { ...NEW_COUNCIL_CHECK_IN, name: "Sam Ortiz" };
    const placed = { ...named, chapterId: "a" };
    expect(
      councilCheckInUnmet({ ...NEW_COUNCIL_CHECK_IN, name: "  " }, []),
    ).toBe(WORDS.needsName);
    expect(councilCheckInUnmet(named, [])).toBe(WORDS.needsChapter);
    expect(councilCheckInUnmet(placed, [])).toBeNull();
    expect(councilCheckInUnmet(placed, ["President"])).toBe(WORDS.needsRole);
    // "None of these" is an answer.
    expect(
      councilCheckInUnmet({ ...placed, role: NO_COUNCIL_ROLE }, ["President"]),
    ).toBeNull();
  });
});
