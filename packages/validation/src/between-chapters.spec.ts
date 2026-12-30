import { describe, expect, it } from "vitest";
import {
  BETWEEN_CHAPTERS_TYPES,
  BETWEEN_WORDS,
  PHONE_OPENS,
  SHARED_ALREADY_ASKED_REFUSAL,
  SHARED_ASK_FIRST_REFUSAL,
  SHARED_REQUEST_CHAPTER_LIMIT_REFUSAL,
  SHARED_REQUEST_DAILY_LIMIT_REFUSAL,
  SHARED_REQUEST_MAX_CHARS,
  SHARED_REQUEST_WEEKLY_LIMIT_REFUSAL,
  SHARED_REQUESTS_PER_DAY,
  SHARED_REQUESTS_PER_WEEK,
  SHARED_REQUESTS_TO_A_CHAPTER_PER_WEEK,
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

describe("a request", () => {
  it("is held to the limits the spec promises", () => {
    expect({
      characters: SHARED_REQUEST_MAX_CHARS,
      day: SHARED_REQUESTS_PER_DAY,
      week: SHARED_REQUESTS_PER_WEEK,
      weekToOneChapter: SHARED_REQUESTS_TO_A_CHAPTER_PER_WEEK,
    }).toEqual({ characters: 500, day: 10, week: 30, weekToOneChapter: 3 });
  });

  it("is refused in words about the sender alone", () => {
    expect([
      SHARED_ASK_FIRST_REFUSAL,
      SHARED_ALREADY_ASKED_REFUSAL,
      SHARED_REQUEST_DAILY_LIMIT_REFUSAL,
      SHARED_REQUEST_WEEKLY_LIMIT_REFUSAL,
      SHARED_REQUEST_CHAPTER_LIMIT_REFUSAL,
    ]).toEqual([
      "Update Frapp to write to them.",
      "You already sent them a request.",
      "You can send 10 requests a day.",
      "You can send 30 requests a week.",
      "You can send 3 requests a week to one chapter.",
    ]);
  });

  it("is a screen a phone names in few enough words to be stored", () => {
    expect(PHONE_OPENS).toContain("requests");
    expect(PHONE_OPENS.length).toBeLessThanOrEqual(20);
    for (const screen of PHONE_OPENS) {
      expect(screen.length).toBeLessThanOrEqual(40);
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

  it("speaks of a request by the sender's first name", () => {
    const words = BETWEEN_WORDS;
    expect(words.requestSent("Leo Park")).toBe(
      "Request sent. Write more once Leo accepts.",
    );
    expect(words.declineRequest("Colin Reyes")).toBe(
      "Decline Colin's request?",
    );
    expect(words.declineLine("Colin Reyes")).toBe("Colin won't be told.");
    expect(words.blockSender("Colin Reyes")).toBe("Block Colin");
    expect(words.aboutRequest(words.accept, "Colin Reyes")).toBe(
      "Accept, Colin's request",
    );
    expect(words.requestTooLong).toBe("Up to 500 characters");
    expect(words.requestsCounted("2")).toBe("Requests, 2");
  });
});

describe("the switch to be found", () => {
  it("names each school, and none when there is none", () => {
    expect(BETWEEN_WORDS.letFind([])).toBe(
      "Let people at other chapters find me",
    );
    expect(BETWEEN_WORDS.letFind(["Westfield"])).toBe(
      "Let people at Westfield find me",
    );
    expect(BETWEEN_WORDS.letFind(["Northgate", "Westfield"])).toBe(
      "Let people at Northgate and Westfield find me",
    );
  });

  it("says what they see, a role only for an officer", () => {
    expect(BETWEEN_WORDS.theySee(["Westfield"], false)).toBe(
      "They see your name, photo, class and bio.",
    );
    expect(BETWEEN_WORDS.theySee(["Westfield"], true)).toBe(
      "They see your name, photo, class, role and bio.",
    );
  });

  it("never says they are seen while nobody can find them", () => {
    for (const officer of [false, true]) {
      expect(BETWEEN_WORDS.theySee([], officer)).toBe(
        "Nobody can find you right now.",
      );
    }
  });
});
