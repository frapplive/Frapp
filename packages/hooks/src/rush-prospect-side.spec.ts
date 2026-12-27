import { describe, expect, it, vi } from "vitest";
import { localIsoDate } from "@repo/formatting";
import { rushPipelineAccess } from "./rush-pipeline";
import {
  RUSH_RATING_STEPS,
  rushFormReferrer,
  rushProspectPickStage,
  rushProspectSideView,
  rushSignUpRows,
} from "./rush-prospect-side";
import type { RushPipelineCandidate, RushStage } from "./use-rush-pipeline";

/** Built from local clock parts, so its day is the same in any time zone. */
function dayKey(day: number): string {
  return localIsoDate(new Date(2026, 0, day, 12));
}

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

function view(
  overrides: Partial<Parameters<typeof rushProspectSideView>[0]> = {},
) {
  return rushProspectSideView({
    candidate: candidate(),
    stages: STAGES,
    access: MEMBER,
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
  it("gives a member the stage and tag controls", () => {
    const shown = view();
    expect(shown).toMatchObject({
      canMove: true,
      canAnswerReferrer: true,
      canTag: true,
      canCreateTag: false,
    });
    expect(shown.stageOptions).toContainEqual({
      value: "bid",
      label: "bid",
      color: "amber",
    });
  });

  it("lets a chair create tags", () => {
    expect(view({ access: CHAIR }).canCreateTag).toBe(true);
  });

  it("drops every control under a paid-write hold", () => {
    expect(view({ access: CHAIR, writable: false })).toMatchObject({
      canMove: false,
      canAnswerReferrer: false,
      canTag: false,
      canCreateTag: false,
    });
  });

  it("doesn't move someone a mark placed, until they are closed", () => {
    const canMove = (stage: string, bid_state: "extended" | "accepted") =>
      view({ candidate: candidate({ stage, bid_state }) }).canMove;
    expect(canMove("bid", "extended")).toBe(false);
    expect(canMove("bid", "accepted")).toBe(false);
    expect(canMove("no", "extended")).toBe(true);
  });

  it("never lets the viewer answer for their own sign-up", () => {
    expect(
      view({ candidate: candidate({ user_id: "me" }) }).canAnswerReferrer,
    ).toBe(false);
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
        referrer_suggestion: {
          user_id: "u-cole",
          display_name: "Cole Hartman",
        },
        referrer_text: "Cole",
        phone: "+15185550142",
        email: "owen@example.edu",
      }),
    ).toEqual([
      { key: "class", label: "Class", value: "2028" },
      { key: "answer-0", label: "Why us?", value: "Friends" },
      {
        key: "referrer",
        label: "Referred by",
        value: "Cole Hartman",
        referrer: {
          member: { id: "u-cole", name: "Cole Hartman" },
          typed: "Cole",
          confirmed: false,
        },
      },
      {
        key: "phone",
        label: "Phone",
        value: "(518) 555-0142",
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

  it("leaves out what they typed when it is the member's own name", () => {
    const referrer = (text: string | null, confirmed: boolean) =>
      rushSignUpRows({
        answers: [],
        email: "owen@example.edu",
        referrer_text: text,
        referrer_suggestion: {
          user_id: "u-cole",
          display_name: "Cole Hartman",
        },
        referrer_confirmed: confirmed,
      })[0]?.referrer;
    expect(referrer("cole hartman ", true)).toEqual({
      member: { id: "u-cole", name: "Cole Hartman" },
      typed: null,
      confirmed: true,
    });
  });

  it("reads what they typed alone when no member matched", () => {
    expect(
      rushSignUpRows({
        answers: [],
        email: "owen@example.edu",
        referrer_text: "Mike from my dorm",
        referrer_suggestion: null,
      })[0],
    ).toEqual({
      key: "referrer",
      label: "Referred by",
      value: "Mike from my dorm",
    });
  });
});
