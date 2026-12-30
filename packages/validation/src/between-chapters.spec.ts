import { describe, expect, it } from "vitest";
import {
  BETWEEN_CHAPTERS_TYPES,
  BETWEEN_WORDS,
  councilJobOf,
  councilJobPeople,
  councilJobPlural,
  isBetweenChapters,
  isOneToOne,
} from "./between-chapters";
import { isAnnouncementChannel } from "./chat-notification-defaults";
import { COUNCIL_JOBS } from "./council-officers";

describe("isBetweenChapters", () => {
  it("is true for a council's channels and a DM between chapters, and nothing else", () => {
    expect(BETWEEN_CHAPTERS_TYPES).toEqual([
      "COUNCIL_JOB",
      "COUNCIL_ANNOUNCEMENTS",
      "SHARED_DM",
    ]);
    for (const type of BETWEEN_CHAPTERS_TYPES) {
      expect(isBetweenChapters({ type })).toBe(true);
    }
    for (const type of ["PUBLIC", "PRIVATE", "ROLE_GATED", "DM", "GROUP_DM"]) {
      expect(isBetweenChapters({ type })).toBe(false);
    }
    expect(isBetweenChapters({})).toBe(false);
    expect(isBetweenChapters({ type: null })).toBe(false);
  });

  it("a council's announcements push like any other message", () => {
    expect(
      isAnnouncementChannel({
        type: "COUNCIL_ANNOUNCEMENTS",
        name: "announcements",
        is_read_only: false,
      }),
    ).toBe(false);
  });
});

describe("isOneToOne", () => {
  it("is true for two people, in one chapter or between two", () => {
    expect(isOneToOne({ type: "DM" })).toBe(true);
    expect(isOneToOne({ type: "SHARED_DM" })).toBe(true);
    for (const type of ["GROUP_DM", "PUBLIC", "COUNCIL_JOB", null, undefined]) {
      expect(isOneToOne({ type })).toBe(false);
    }
  });
});

describe("the words for a job", () => {
  // The names `create_council_channels` stores are these, hyphenated.
  it("names every job's channel", () => {
    expect(
      COUNCIL_JOBS.map((job) =>
        councilJobPlural(job).toLowerCase().replaceAll(" ", "-"),
      ),
    ).toEqual([
      "exec-board",
      "presidents",
      "vice-presidents",
      "treasurers",
      "secretaries",
      "risk-managers",
      "social-chairs",
      "recruitment-chairs",
      "philanthropy-chairs",
      "scholarship-chairs",
      "new-member-educators",
    ]);
  });

  it("finds a job by the key it is stored under", () => {
    for (const job of COUNCIL_JOBS) {
      expect(councilJobOf(job.toLowerCase())).toBe(job);
    }
    expect(councilJobOf(null)).toBeNull();
    expect(councilJobOf("webmaster")).toBeNull();
  });

  it("counts people", () => {
    expect(councilJobPeople("President", 17)).toBe("17 presidents");
    expect(councilJobPeople("President", 1)).toBe("1 president");
    expect(councilJobPeople("Secretary", 2)).toBe("2 secretaries");
    expect(councilJobPeople("Exec board", 12)).toBe("12 exec board members");
    expect(councilJobPeople("Exec board", 1)).toBe("1 exec board member");
    expect(councilJobPeople(null, 34)).toBe("34 officers");
  });

  it("says who is in one", () => {
    expect(BETWEEN_WORDS.headerLine("President", 17, 2)).toBe(
      "17 presidents, 2 council officers",
    );
    expect(BETWEEN_WORDS.headerLine("President", 17, 1)).toBe(
      "17 presidents, 1 council officer",
    );
    expect(BETWEEN_WORDS.headerLine(null, 34, 0)).toBe("34 officers");
  });

  it("says who someone at another chapter is", () => {
    expect(BETWEEN_WORDS.personLine("President", "Delta Nu Rho")).toBe(
      "President, Delta Nu Rho",
    );
    expect(BETWEEN_WORDS.personLine(null, "Delta Nu Rho")).toBe("Delta Nu Rho");
    expect(BETWEEN_WORDS.personLine(null, null)).toBe("");
    expect(BETWEEN_WORDS.chapterCount(17)).toBe("17 chapters");
    expect(BETWEEN_WORDS.chapterCount(1)).toBe("1 chapter");
  });
});
