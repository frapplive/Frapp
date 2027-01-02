import {
  SERVICE_RECEIPT_REQUIRED_CODE,
  SERVICE_RECEIPT_REQUIRED_MESSAGE,
} from "@repo/validation";
import { describe, expect, it } from "vitest";
import {
  durationWords,
  emptyLogDraft,
  hoursFigure,
  hoursHeadlines,
  logAgainDraft,
  logHoursBody,
  logHoursUnmet,
  pointsRecord,
  pointsTally,
  ownProfileComing,
  profileFigures,
  profileDoorFor,
  profileDoorOf,
  profileOpening,
  profileTabs,
  proofPathRefusedOf,
  proofRequired,
  readServiceEntry,
  receiptRequiredOf,
  serviceEntries,
  serviceEntryMeta,
  serviceEntrySpoken,
  serviceEntryTitle,
  serviceSymbol,
  serviceStateDetail,
  studyFigure,
  studyOwedFigure,
  PROFILE_RECORDS_WORDS as WORDS,
} from "./profile-records";
import type { ActivityStanding } from "./activity-standing";

// Noon, local, so no time zone moves a day.
const NOW = new Date(2026, 10, 30, 12);

const entry = (overrides: Record<string, unknown> = {}) => ({
  id: "e1",
  date: "2026-11-22",
  duration_minutes: 60,
  description: "Campus cleanup",
  status: "PENDING",
  proof_path: null,
  reviewed_by: null,
  review_comment: null,
  created_at: "2026-11-22T18:00:00",
  ...overrides,
});

describe("tabs", () => {
  it("draws About, then Points and Hours only where the chapter uses them", () => {
    expect(profileTabs({ points: false, hours: false })).toEqual(["about"]);
    expect(profileTabs({ points: true, hours: false })).toEqual([
      "about",
      "points",
    ]);
    expect(profileTabs({ points: true, hours: true })).toEqual([
      "about",
      "points",
      "hours",
    ]);
  });
});

describe("figures", () => {
  it("writes durations out and hours to a tenth", () => {
    expect(durationWords(90)).toBe("1 hour 30 minutes");
    expect(durationWords(120)).toBe("2 hours");
    expect(durationWords(40)).toBe("40 minutes");
    expect(hoursFigure(180)).toBe("3");
    expect(hoursFigure(390)).toBe("6.5");
    expect(hoursFigure(0)).toBe("0");
  });

  it("never rounds time studied up, so what is short never reads as done", () => {
    expect(studyFigure(112)).toBe("1.8");
    expect(studyFigure(179)).toBe("2.9");
    expect(studyFigure(180)).toBe("3");
    expect(studyFigure(5)).toBe("0");
    expect(studyFigure(-10)).toBe("0");
  });

  it("says study hours owed as they were set", () => {
    expect(studyOwedFigure(180)).toBe("3");
    expect(studyOwedFigure(90)).toBe("1.5");
    expect(studyOwedFigure(75)).toBe("1.25");
  });
});

describe("points", () => {
  it("reads the balance and every line, newest first, titled by reason", () => {
    const record = pointsRecord(
      {
        balance: 164,
        transactions: [
          {
            id: "t2",
            amount: -5,
            category: "FINE",
            description: "Missed house cleanup",
            created_at: "2026-11-21T15:00:00",
          },
          {
            id: "t1",
            amount: 10,
            category: "ATTENDANCE",
            description: "Chapter meeting",
            created_at: "2026-11-29T20:00:00",
          },
          { id: "t3", amount: 3, category: "STUDY", description: "" },
          { amount: 4 },
        ],
      },
      NOW,
    );
    expect(record.balance).toBe(164);
    expect(record.lines.map((line) => line.id)).toEqual(["t1", "t2", "t3"]);
    expect(record.lines[0]).toMatchObject({
      title: "Chapter meeting",
      meta: "Attendance",
      day: { month: "Nov", date: "29" },
      color: "amber",
      amount: "+10",
      negative: false,
    });
    expect(record.lines[1]).toMatchObject({ amount: "-5", negative: true });
    expect(record.lines[1]!.spoken).toBe(
      "Missed house cleanup, Fine · Saturday, November 21, minus 5 points",
    );
    // No reason: titled by its category, which the meta then leaves out.
    expect(record.lines[2]).toMatchObject({ title: "Study", meta: "" });
  });

  it("says what each line was for, where that has a page", () => {
    const sourceOf = (metadata?: unknown) =>
      pointsRecord({ transactions: [{ id: "t", amount: 1, metadata }] }, NOW)
        .lines[0]!.source;
    expect(sourceOf({ event_id: "e1", mark: true })).toEqual({
      kind: "event",
      id: "e1",
    });
    expect(sourceOf({ task_id: "k1" })).toEqual({ kind: "task", id: "k1" });
    expect(sourceOf({ service_entry_id: "s1" })).toEqual({
      kind: "service",
      id: "s1",
    });
    // An officer's adjustment is its reason, which the line already says.
    expect(sourceOf({ adjusted_by: "u1", reason: "Cleanup" })).toBeNull();
    expect(sourceOf()).toBeNull();
  });

  it("says a line's year where its day alone would name the wrong one", () => {
    const at = (created_at: string) =>
      pointsRecord(
        {
          transactions: [
            {
              id: "t",
              amount: 1,
              category: "SERVICE",
              description: "x",
              created_at,
            },
          ],
        },
        NOW,
      ).lines[0]!.meta;
    expect(at("2025-11-20T12:00:00")).toBe("Service · 2025");
    expect(at("2026-01-20T12:00:00")).toBe("Service");
  });

  it("leads with your place, or with what the number covers", () => {
    const place = { text: "#2 of 23", spoken: "ranked 2 of 23" };
    expect(pointsTally(1240, place)).toEqual({
      figure: "1,240",
      unit: "points",
      name: "#2 of 23",
      line: "This semester",
      spoken: "1,240 points this semester, ranked 2 of 23",
    });
    expect(pointsTally(1, null)).toMatchObject({
      unit: "point",
      name: "This semester",
      line: null,
    });
  });

  it("knows no balance before the read answers", () => {
    expect(pointsRecord(undefined)).toEqual({ balance: null, lines: [] });
  });
});

describe("service entries", () => {
  it("drops rows it can't draw and sorts the latest day first", () => {
    const rows = serviceEntries([
      entry({ id: "old", date: "2026-11-01" }),
      entry({ id: "new" }),
      { id: "broken" },
      entry({ id: "odd", status: "MAYBE" }),
    ]);
    expect(rows.map((row) => row.id)).toEqual(["new", "old"]);
  });

  it("gives each status its symbol and word", () => {
    expect(serviceSymbol("APPROVED")).toEqual({
      status: "done",
      word: "Approved",
    });
    expect(serviceSymbol("PENDING")).toEqual({
      status: "waiting",
      word: "Waiting for approval",
    });
    expect(serviceSymbol("REJECTED")).toEqual({
      status: "absent",
      word: "Not approved",
    });
  });

  it("reads a row's title, meta line and the symbol's detail", () => {
    const waiting = readServiceEntry(entry())!;
    expect(serviceEntryTitle(waiting)).toBe("Campus cleanup");
    expect(serviceEntryMeta(waiting, NOW)).toBe(
      "1 hour · Waiting for approval",
    );
    expect(serviceEntrySpoken(waiting, NOW)).toBe(
      "Campus cleanup, Sunday, November 22, 1 hour, Waiting for approval",
    );
    expect(serviceEntryMeta({ ...waiting, date: "2025-11-22" }, NOW)).toBe(
      "1 hour · Waiting for approval · 2025",
    );
    expect(serviceStateDetail(waiting, null, NOW)).toBe(
      "Sent Sunday, November 22",
    );
    const no = readServiceEntry(
      entry({
        status: "REJECTED",
        reviewed_by: "u-luke",
        review_comment: " Not service ",
      }),
    )!;
    expect(no.reviewComment).toBe("Not service");
    expect(serviceStateDetail(no, "Luke Anders", NOW)).toBe("Luke Anders");
    expect(serviceEntryTitle({ ...no, description: "" })).toBe("Service");
  });
});

describe("the two numbers", () => {
  const standing = (part: Partial<ActivityStanding>): ActivityStanding => ({
    points: null,
    required_events: null,
    service: null,
    study: null,
    unavailable: [],
    ...part,
  });
  type Study = NonNullable<ActivityStanding["study"]>;
  const studied = (part: Partial<Study>, now = NOW) =>
    hoursHeadlines(
      standing({
        study: {
          minutes: 0,
          week_start: "2026-11-29T05:00:00Z",
          goal_minutes: null,
          semester_minutes: 750,
          owed: null,
          ...part,
        },
      }),
      now,
    ).study!;

  it("says 3 of 5 only where the chapter set a goal", () => {
    const service = {
      approved_minutes: 180,
      pending_minutes: 60,
      goal_minutes: 300,
    };
    const withGoal = hoursHeadlines(standing({ service }));
    expect(withGoal.service).toEqual({
      figure: "3",
      says: "of 5 service hours this semester",
      share: 0.6,
      spoken: "3 of 5 service hours this semester",
    });
    expect(withGoal.waiting).toBe("1 hour waiting for approval");
    expect(
      hoursHeadlines(standing({ service: { ...service, goal_minutes: null } }))
        .service,
    ).toEqual({
      figure: "3",
      says: "Service hours this semester",
      share: null,
      spoken: "3 service hours this semester",
    });
  });

  it("says this week's study hours against what you owe every week (#8758)", () => {
    const weekly = { kind: "weekly", due_on: null } as const;
    expect(
      studied({ owed: { ...weekly, minutes: 180, done_minutes: 112 } }).spoken,
    ).toBe("1.8 of 3 study hours this week");
    expect(
      studied({ owed: { ...weekly, minutes: 60, done_minutes: 30 } }).spoken,
    ).toBe("0.5 of 1 study hour this week");
  });

  it("names the day study hours owed once are due, with its year only when it is over half a year off", () => {
    const owed = {
      kind: "once",
      minutes: 360,
      due_on: "2027-01-31",
      done_minutes: 120,
    } as const;
    expect(studied({ owed }).spoken).toBe("2 of 6 study hours by January 31");
    expect(studied({ owed: { ...owed, due_on: "2027-08-31" } }).spoken).toBe(
      "2 of 6 study hours by August 31, 2027",
    );
  });

  it("says the semester's study hours when you owe none", () => {
    expect(studied({ minutes: 60 })).toEqual({
      figure: "12.5",
      says: "Study hours this semester",
      share: null,
      spoken: "12.5 study hours this semester",
    });
    expect(studied({ semester_minutes: 60 }).spoken).toBe(
      "1 study hour this semester",
    );
  });

  it("leaves a number out when it couldn't be read", () => {
    const none = hoursHeadlines(standing({}));
    expect(none).toEqual({ service: null, study: null, waiting: null });
    expect(hoursHeadlines(undefined).service).toBeNull();
  });
});

describe("log hours", () => {
  it("greys Send until what, how long and any required proof are there", () => {
    const draft = emptyLogDraft(NOW);
    expect(draft.day).toBe("2026-11-30");
    const none = { required: false, added: false };
    expect(logHoursUnmet(draft, none)).toBe(WORDS.unmetWhat);
    const said = { ...draft, description: "Food bank" };
    expect(logHoursUnmet({ ...said, hours: 0, minutes: 0 }, none)).toBe(
      WORDS.unmetHowLong,
    );
    expect(logHoursUnmet(said, { required: true, added: false })).toBe(
      WORDS.unmetProof,
    );
    expect(logHoursUnmet(said, { required: true, added: true })).toBeNull();
    expect(logHoursUnmet(said, none)).toBeNull();
  });

  it("builds the body, with proof only when there is some", () => {
    const draft = {
      description: " Food bank ",
      day: "2026-11-28",
      hours: 2,
      minutes: 15,
    };
    expect(logHoursBody(draft, null)).toEqual({
      date: "2026-11-28",
      duration_minutes: 135,
      description: "Food bank",
    });
    expect(logHoursBody(draft, "proof/a.jpg").proof_path).toBe("proof/a.jpg");
  });

  it("logs an entry that wasn't approved again with its words, day and length", () => {
    const no = readServiceEntry(
      entry({ status: "REJECTED", duration_minutes: 100 }),
    )!;
    expect(logAgainDraft(no)).toEqual({
      description: "Campus cleanup",
      day: "2026-11-22",
      hours: 1,
      minutes: 45,
    });
  });

  it("asks for proof where the config says so, or once the API said so", () => {
    const on = [{ key: "wf_hours_receipt", enabled: true }];
    expect(proofRequired({ workflows: on, refusedForProof: false })).toBe(true);
    expect(
      proofRequired({ workflows: undefined, refusedForProof: false }),
    ).toBe(false);
    expect(proofRequired({ workflows: undefined, refusedForProof: true })).toBe(
      true,
    );
  });
});

describe("profileOpening (3D7, #7439)", () => {
  it("opens Points, or Hours on the view a door names", () => {
    expect(profileOpening("points")).toEqual({
      tab: "points",
      hoursView: null,
      logHours: false,
    });
    expect(profileOpening("service")).toEqual({
      tab: "hours",
      hoursView: "service",
      logHours: false,
    });
    expect(profileOpening("study")).toEqual({
      tab: "hours",
      hoursView: "study",
      logHours: false,
    });
  });

  it("opens Log hours only with New's mark on Service", () => {
    expect(profileOpening("service", "1").logHours).toBe(true);
    expect(profileOpening("study", "1").logHours).toBe(false);
    expect(profileOpening("points", "1").logHours).toBe(false);
    expect(profileOpening(null, "1").logHours).toBe(false);
  });

  it("is About for nothing or a door that doesn't exist", () => {
    for (const value of [null, undefined, "", "dues", "constructor"]) {
      expect(profileOpening(value).tab).toBe("about");
      expect(profileDoorOf(value)).toBeNull();
    }
  });

  it("names a tab back as the door that opens it", () => {
    expect(profileDoorFor("about")).toBeNull();
    expect(profileDoorFor("points")).toBe("points");
    expect(profileDoorFor("hours")).toBe("service");
    expect(profileDoorFor("hours", "study")).toBe("study");
    for (const door of ["points", "service", "study"] as const) {
      const opened = profileOpening(door);
      expect(profileDoorFor(opened.tab, opened.hoursView ?? undefined)).toBe(
        door,
      );
    }
  });
});

describe("the numbers under your name (Paul, 2026-12-14)", () => {
  const hours = {
    required_events: null,
    service: { approved_minutes: 1_860, pending_minutes: 0, goal_minutes: 300 },
    study: null,
    unavailable: [],
  } as unknown as ActivityStanding;

  it("reads your points this semester and your approved service hours", () => {
    const shown = profileFigures({
      points: { on: true, data: { balance: 1_240, transactions: [] } },
      hours: { on: true, standing: hours },
    });
    expect(shown.points).toEqual({
      figure: "1,240",
      label: "Points",
      spoken: "1,240 points",
    });
    expect(shown.hours).toEqual({
      figure: "31",
      label: "Service hours",
      spoken: "31 service hours",
    });
  });

  it("reads your study hours against what you owe, as Hours leads with (#8758)", () => {
    const standing = {
      ...hours,
      study: {
        minutes: 112,
        week_start: "2026-11-29T05:00:00Z",
        goal_minutes: 180,
        semester_minutes: 750,
        owed: { kind: "weekly", minutes: 180, due_on: null, done_minutes: 112 },
      },
    } as unknown as ActivityStanding;
    const input = { points: { on: false, data: null } };
    expect(
      profileFigures({ ...input, hours: { on: true, standing } }).study,
    ).toEqual({
      figure: "1.8",
      label: "Study hours",
      spoken: "1.8 of 3 study hours this week",
    });
    expect(
      profileFigures({ ...input, hours: { on: false, standing } }).study,
    ).toBeNull();
  });

  it("says one hour as one", () => {
    const one = {
      ...hours,
      service: { approved_minutes: 60, pending_minutes: 0, goal_minutes: null },
    } as unknown as ActivityStanding;
    expect(
      profileFigures({
        points: { on: false, data: null },
        hours: { on: true, standing: one },
      }).hours?.spoken,
    ).toBe("1 service hour");
  });

  it("says points in the chapter's word", () => {
    const shown = profileFigures({
      points: { on: true, data: { balance: 1, transactions: [] } },
      hours: { on: false, standing: hours },
      words: { point: "merit", points: "merits" },
    });
    expect(shown.points).toMatchObject({ label: "Merits", spoken: "1 merit" });
  });

  it("leaves a number out where its module is off or unread, never a zero", () => {
    expect(
      profileFigures({
        points: { on: false, data: { balance: 9, transactions: [] } },
        hours: { on: true, standing: undefined },
      }),
    ).toEqual({ points: null, hours: null, study: null });
  });
});

describe("ownProfileComing (#7607)", () => {
  const read = (fetchStatus: "fetching" | "paused", failureCount = 0) => ({
    data: undefined,
    errorUpdateCount: 0,
    failureCount,
    fetchStatus,
  });
  const out = read("fetching");
  const offline = read("paused");
  const landed = { coming: false };
  const at = (patch: Partial<Parameters<typeof ownProfileComing>[0]> = {}) =>
    ownProfileComing({
      modules: "ready",
      points: offline,
      standing: offline,
      directory: landed,
      member: offline,
      details: landed,
      status: landed,
      ...patch,
    });

  it("holds the numbers together, and the card's rows together", () => {
    const none = { nameComing: false, figuresComing: false, cardComing: false };
    expect(at()).toEqual(none);
    for (const patch of [
      { modules: "loading" },
      { points: out },
      { standing: out },
    ])
      expect(at(patch)).toEqual({ ...none, figuresComing: true });
    for (const patch of [{ directory: { coming: true } }, { member: out }])
      expect(at(patch)).toEqual({
        ...none,
        nameComing: true,
        cardComing: true,
      });
    expect(at({ details: { coming: true } })).toEqual({
      ...none,
      cardComing: true,
    });
    expect(at({ status: { coming: true } })).toEqual({
      ...none,
      nameComing: true,
    });
  });

  it("holds nothing for a read that failed once", () => {
    const retrying = read("fetching", 1);
    expect(
      at({ points: retrying, standing: retrying, member: retrying }),
    ).toEqual({ nameComing: false, figuresComing: false, cardComing: false });
  });
});

/** What the API's `AllExceptionsFilter` sends. */
function wireError(statusCode: number, message: string) {
  return { statusCode, error: "Error", message, requestId: "req_test" };
}

describe("receiptRequiredOf", () => {
  /** What `AllExceptionsFilter` sends for the receipt policy's throw. */
  const receiptMissing = (statusCode: number, code?: string) => ({
    ...wireError(statusCode, SERVICE_RECEIPT_REQUIRED_MESSAGE),
    ...(code === undefined ? {} : { code }),
  });

  it("recognises the receipt policy's 400 by its code", () => {
    // The literal, not the constant: an installed build keeps matching what
    // it shipped with, so renaming the code must fail here first.
    expect(
      receiptRequiredOf(receiptMissing(400, "service_entry.receipt_required")),
    ).toBe(true);
    expect(SERVICE_RECEIPT_REQUIRED_CODE).toBe(
      "service_entry.receipt_required",
    );
  });

  it("recognises it whatever the message says", () => {
    expect(
      receiptRequiredOf({
        ...receiptMissing(400, SERVICE_RECEIPT_REQUIRED_CODE),
        message: "Attach a receipt to log these hours.",
      }),
    ).toBe(true);
  });

  it.each([
    ["another 400", wireError(400, "description is required")],
    ["the same words on a 400 without the code", receiptMissing(400)],
    [
      "the code on another status",
      receiptMissing(403, SERVICE_RECEIPT_REQUIRED_CODE),
    ],
    ["a network error", new Error("Network request failed")],
  ])("ignores %s", (_label, error) => {
    expect(receiptRequiredOf(error)).toBe(false);
  });
});

describe("proofPathRefusedOf", () => {
  it.each([
    "proof_path must be a proof file you uploaded in this chapter",
    "proof_path does not reference an uploaded proof file",
  ])("reads the create's 400 %j as the path refused", (message) => {
    expect(proofPathRefusedOf(wireError(400, message))).toBe(true);
  });

  it.each([
    [
      "the receipt policy's 400",
      {
        ...wireError(400, SERVICE_RECEIPT_REQUIRED_MESSAGE),
        code: SERVICE_RECEIPT_REQUIRED_CODE,
      },
    ],
    ["a server failure", wireError(500, "Internal server error")],
    ["a network error", new Error("Network request failed")],
  ])("leaves the path alone on %s", (_label, error) => {
    expect(proofPathRefusedOf(error)).toBe(false);
  });
});
