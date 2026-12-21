import { describe, expect, it, vi } from "vitest";
import { localIsoDate } from "@repo/formatting";
import { rushPipelineAccess } from "./rush-pipeline";
import {
  RUSH_RATING_STEPS,
  rushFollowUpDayLine,
  rushFormReferrer,
  rushProspectPickStage,
  rushProspectSideView,
  rushSignUpRows,
  rushSignUpView,
  type RushSignUpSubmission,
} from "./rush-prospect-side";
import type { RushPipelineCandidate, RushStage } from "./use-rush-pipeline";

/** Built from local clock parts, so its day is the same in any time zone. */
function dayKey(day: number): string {
  return localIsoDate(new Date(2026, 0, day, 12));
}
const TODAY = dayKey(20);

function stage(
  key: string,
  position: number,
  category: RushStage["category"] = "met",
  hidden = false,
): RushStage {
  return { id: key, key, label: key, category, position, hidden } as RushStage;
}
const STAGES = [
  stage("met", 0),
  stage("bid", 1, "bid_ready"),
  stage("no", 2, "closed"),
];

function candidate(
  overrides: Partial<RushPipelineCandidate> = {},
): RushPipelineCandidate {
  return {
    id: "p1",
    user_id: null,
    display_name: "Jordan Lee",
    stage: "met",
    owner_id: null,
    owner_name: null,
    follow_up_on: null,
    follow_up_note: null,
    follow_up_user_id: null,
    closed_reason: null,
    bid_state: null,
    created_at: new Date(2026, 0, 1, 12).toISOString(),
    last_contact_on: dayKey(1),
    tag_ids: [],
    origin: "manual",
    ...overrides,
  } as RushPipelineCandidate;
}

const MEMBER = rushPipelineAccess([
  "members:view",
  "rush:view",
  "rush:add",
  "rush:notes",
  "rush:vote",
]);
const CHAIR = rushPipelineAccess([
  "members:view",
  "rush:view",
  "rush:add",
  "rush:notes",
  "rush:vote",
  "rush:view_results",
  "rush:manage",
]);
const VIEWER = rushPipelineAccess(["members:view", "rush:view"]);

function view(
  overrides: Partial<Parameters<typeof rushProspectSideView>[0]> = {},
) {
  return rushProspectSideView({
    candidate: candidate(),
    stages: STAGES,
    access: MEMBER,
    staleDays: 7,
    today: TODAY,
    viewerId: "me",
    writable: true,
    ...overrides,
  });
}

describe("RUSH_RATING_STEPS", () => {
  it("is every star from 1 to 5", () => {
    expect(RUSH_RATING_STEPS).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("rushProspectSideView", () => {
  it("gives a member the stage, follow-up and tag controls but no results", () => {
    const shown = view();
    expect(shown).toMatchObject({
      closed: false,
      canMove: true,
      canEditFollowUp: true,
      canTag: true,
      canCreateTag: false,
      results: null,
      showVotes: true,
      thinks: true,
    });
    expect(shown.stageOptions.map((option) => option.value)).toContain("bid");
  });

  it("shows a role with results the rating summary and lets it create tags", () => {
    const shown = view({
      access: CHAIR,
      candidate: candidate({ rating_count: 0, vote_count: 2 }),
    });
    expect(shown.results).toBe("No ratings yet");
    expect(shown.canCreateTag).toBe(true);
  });

  it("drops every control under a paid-write hold", () => {
    expect(view({ access: CHAIR, writable: false })).toMatchObject({
      canMove: false,
      canEditFollowUp: false,
      canTag: false,
      canCreateTag: false,
    });
  });

  it("never lets the viewer set their own follow-up", () => {
    expect(
      view({ candidate: candidate({ user_id: "me" }) }).canEditFollowUp,
    ).toBe(false);
  });

  it("knows a closed stage and a stale prospect", () => {
    expect(view({ candidate: candidate({ stage: "no" }) }).closed).toBe(true);
    expect(view().stale).toBe(true);
    expect(
      view({ candidate: candidate({ last_contact_on: dayKey(19) }) }).stale,
    ).toBe(false);
  });

  it("says nothing of what the chapter thinks to a role that neither votes nor sees results", () => {
    expect(view({ access: VIEWER })).toMatchObject({
      thinks: false,
      showVotes: false,
    });
  });
});

describe("rushProspectPickStage", () => {
  it("moves to the stage picked", () => {
    const onMove = vi.fn();
    const who = candidate();
    rushProspectPickStage(who, STAGES, "bid", onMove);
    expect(onMove).toHaveBeenCalledWith(who, [STAGES[1]]);
  });

  it("does nothing for a key no stage has", () => {
    const onMove = vi.fn();
    rushProspectPickStage(candidate(), STAGES, "gone", onMove);
    expect(onMove).not.toHaveBeenCalled();
  });
});

describe("rushFollowUpDayLine", () => {
  it("says the day capitalized, then what to do", () => {
    expect(rushFollowUpDayLine(dayKey(21), TODAY, "Call him")).toBe(
      "Tomorrow, Call him",
    );
    expect(rushFollowUpDayLine(TODAY, TODAY, null)).toBe("Today");
  });
});

describe("rushFormReferrer", () => {
  it("names the member the referrer text matched first", () => {
    expect(
      rushFormReferrer({
        referrer_suggestion: { display_name: "Cole Hartman" },
        referrer_text: "cole",
      }),
    ).toBe("Cole Hartman");
  });

  it("falls back to the typed text, else nobody", () => {
    expect(
      rushFormReferrer({ referrer_suggestion: null, referrer_text: "cole" }),
    ).toBe("cole");
    expect(
      rushFormReferrer({ referrer_suggestion: null, referrer_text: null }),
    ).toBeNull();
  });
});

describe("rushSignUpRows", () => {
  it("lists class, answers, referrer, phone and email in the board's order, with how to reach them", () => {
    expect(
      rushSignUpRows({
        class_year: 2028,
        answers: [{ question: "Why us?", answer: "Friends" }],
        referrer_suggestion: { display_name: "Cole Hartman" },
        referrer_text: "Cole",
        phone: "+15185550142",
        email: "owen@example.edu",
      }),
    ).toEqual([
      { key: "class", label: "Class", value: "2028" },
      { key: "answer-0", label: "Why us?", value: "Friends" },
      { key: "referrer", label: "Referred by", value: "Cole Hartman" },
      {
        key: "phone",
        label: "Phone",
        value: "+15185550142",
        href: "tel:+15185550142",
      },
      {
        key: "email",
        label: "Email",
        value: "owen@example.edu",
        href: "mailto:owen@example.edu",
      },
    ]);
  });

  it("leaves out what the form didn't get, and always keeps the email", () => {
    expect(
      rushSignUpRows({ answers: [], email: "owen@example.edu" }).map(
        (row) => row.key,
      ),
    ).toEqual(["email"]);
  });
});

describe("rushSignUpView", () => {
  const RECRUITER = rushPipelineAccess([
    "members:view",
    "rush:view",
    "rush:add",
  ]);
  const submission: RushSignUpSubmission = {
    answers: [],
    email: "owen@example.edu",
    referrer_text: "Mike from my dorm",
    referrer_suggestion: { display_name: "Michael Smith" },
    referrer_confirmed: false,
    namesake: { candidate_id: "p0", display_name: "Owen Bradley" },
  };
  const handAdded = candidate({
    id: "p0",
    display_name: "Owen Bradley",
    stage: "met",
    origin: "manual",
    created_by_name: "Cole Hartman",
  });
  const view = (
    extra: Partial<RushSignUpSubmission> = {},
    {
      access = RECRUITER,
      writable = true,
      bid = "none" as RushPipelineCandidate["bid_state"],
    } = {},
  ) =>
    rushSignUpView(
      { ...submission, ...extra },
      {
        access,
        writable,
        candidate: { bid_state: bid },
        stages: STAGES,
        others: [handAdded],
      },
    );
  const referrer = (v: ReturnType<typeof view>) =>
    v.rows.find((row) => row.key === "referrer");

  it("asks a recruiter about the namesake, with what tells it apart", () => {
    expect(view().namesake).toEqual({
      candidateId: "p0",
      name: "Owen Bradley",
      ask: "Same person as Owen Bradley, added by hand?",
      facts: "Added by Cole Hartman · met",
      held: null,
    });
  });

  it("greys Same person while this prospect holds a live bid", () => {
    expect(view({}, { bid: "extended" }).namesake?.held).toBe(
      "Rescind the bid first",
    );
    expect(view({}, { bid: "accepted" }).namesake?.held).toBe(
      "Rescind the bid first",
    );
    expect(view({}, { bid: "declined" }).namesake?.held).toBeNull();
  });

  it("offers Confirm on the suggested referrer with what they typed", () => {
    expect(referrer(view())).toEqual({
      key: "referrer",
      label: "Referred by",
      value: "Michael Smith",
      confirm: { name: "Michael Smith" },
      typed: "Wrote “Mike from my dorm”",
    });
    expect(
      referrer(view({ referrer_text: "michael smith " }))?.typed,
    ).toBeUndefined();
  });

  it("says a confirmed referrer to everyone, and asks no one", () => {
    const confirmed = view(
      { referrer_confirmed: true, namesake: null },
      { access: rushPipelineAccess(["members:view", "rush:view"]) },
    );
    expect(referrer(confirmed)).toEqual({
      key: "referrer",
      label: "Referred by",
      value: "Michael Smith",
      confirmed: true,
    });
  });

  it("asks nothing without rush:add or under a hold, but shows the typed answer", () => {
    for (const v of [
      view({}, { access: rushPipelineAccess(["members:view", "rush:view"]) }),
      view({}, { writable: false }),
    ]) {
      expect(v.namesake).toBeNull();
      expect(referrer(v)?.confirm).toBeUndefined();
      expect(referrer(v)?.typed).toBe("Wrote “Mike from my dorm”");
    }
  });

  it("reads the typed answer alone once the match is dropped", () => {
    expect(
      referrer(view({ referrer_suggestion: null, namesake: null })),
    ).toEqual({
      key: "referrer",
      label: "Referred by",
      value: "Mike from my dorm",
    });
  });
});
