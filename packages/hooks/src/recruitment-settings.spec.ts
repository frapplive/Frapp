import { describe, expect, it } from "vitest";
import {
  RECRUITMENT_NONE,
  RECRUITMENT_WORDS,
  acceptDays,
  daysProblem,
  interestFormStatus,
  interestFormUrl,
  pickedId,
  questionProblem,
  questionSummary,
  questionsWith,
  questionsWithout,
  recruitmentAccess,
  recruitmentPicks,
  shownFormUrl,
  shownStageCount,
  sortedTags,
} from "./recruitment-settings";
import type { InterestFormQuestion } from "./use-interest-form";
import type { RushSettings, RushStage, RushTag } from "./use-rush-pipeline";

const settings = (patch: Partial<RushSettings> = {}): RushSettings => ({
  stale_days: 7,
  bid_expiry_days: 3,
  new_member_role_id: null,
  default_new_member_role_id: "pledge",
  contacts_group_id: null,
  contacts_group_skipped: [],
  contacts_role_id: null,
  contacts_role_skipped: [],
  card_channel_id: null,
  ...patch,
});

const roles = [
  { id: "president", name: "President", permissions: ["*"] },
  { id: "pledge", name: "New member", permissions: [] },
  { id: "chair", name: "Recruitment chair", permissions: ["rush:manage"] },
];

const question = (
  patch: Partial<InterestFormQuestion> = {},
): InterestFormQuestion => ({
  id: "q1",
  type: "short_answer",
  title: "Major",
  required: false,
  ...patch,
});

describe("recruitmentAccess", () => {
  it("reads with members:view and rush:view, changes with rush:manage", () => {
    expect(recruitmentAccess(["members:view", "rush:view"])).toEqual({
      view: true,
      manage: false,
    });
    expect(
      recruitmentAccess(["members:view", "rush:view", "rush:manage"]),
    ).toEqual({ view: true, manage: true });
    expect(recruitmentAccess(["rush:manage"])).toEqual({
      view: false,
      manage: false,
    });
    expect(recruitmentAccess(["*"])).toEqual({ view: true, manage: true });
    expect(recruitmentAccess(undefined).view).toBe(false);
  });
});

describe("days", () => {
  it("takes up to two digits", () => {
    expect(acceptDays("")).toBe(true);
    expect(acceptDays("14")).toBe(true);
    expect(acceptDays("140")).toBe(false);
    expect(acceptDays("1a")).toBe(false);
  });

  it("says a number out of range", () => {
    expect(daysProblem("stale", "7")).toBeNull();
    expect(daysProblem("stale", "0")).toBe("Pick from 1 to 60 days.");
    expect(daysProblem("bid", "31")).toBe("Pick from 1 to 30 days.");
    expect(daysProblem("bid", "")).toBe("Pick from 1 to 30 days.");
  });
});

describe("recruitmentPicks", () => {
  it("offers the default role first and never the President's", () => {
    const picks = recruitmentPicks({
      settings: settings(),
      roles,
      channels: [],
    });
    expect(picks.role.value).toBe(RECRUITMENT_NONE);
    expect(picks.role.options.map((o) => o.label)).toEqual([
      "New member (default)",
      "Recruitment chair",
    ]);
    expect(picks.role.noRole).toBe(false);
  });

  it("asks for a pick when the New members tier has no role", () => {
    const picks = recruitmentPicks({
      settings: settings({ default_new_member_role_id: null }),
      roles,
      channels: [],
    });
    expect(picks.role.value).toBeNull();
    expect(picks.role.noRole).toBe(true);
  });

  it("doesn't ask before the roles are read", () => {
    const picks = recruitmentPicks({
      settings: settings({ default_new_member_role_id: null }),
      roles: undefined,
      channels: undefined,
    });
    expect(picks.role.noRole).toBe(false);
  });

  it("lists open channels only, and says who isn't told", () => {
    const picks = recruitmentPicks({
      settings: settings({
        card_channel_id: "c1",
        contacts_role_id: "chair",
        contacts_role_skipped: [{ user_id: "u", display_name: "Sam Lee" }],
      } as Partial<RushSettings>),
      roles,
      channels: [
        { id: "c1", name: "recruitment" },
        { id: "c2", name: "old", archived_at: "2026-01-01" },
        { id: "c3", name: "dm", type: "DM" },
      ],
    });
    expect(picks.card.value).toBe("c1");
    expect(picks.card.options.map((o) => o.label)).toEqual([
      "No card",
      "#recruitment",
    ]);
    expect(picks.contacts.value).toBe("chair");
    expect(picks.contacts.skipped).toBe(
      "Sam Lee can't open recruitment, so isn't told.",
    );
  });

  it("shows nothing picked for a pick that's gone", () => {
    const picks = recruitmentPicks({
      settings: settings({ new_member_role_id: "gone", card_channel_id: "x" }),
      roles,
      channels: [],
    });
    expect(picks.role.value).toBeNull();
    expect(picks.card.value).toBeNull();
  });

  it("sends none as null", () => {
    expect(pickedId(RECRUITMENT_NONE)).toBeNull();
    expect(pickedId("chair")).toBe("chair");
  });
});

describe("the tools' rows", () => {
  it("says whether the form takes interest", () => {
    expect(interestFormStatus(undefined)).toBeNull();
    expect(interestFormStatus({ offered: false, form: null, labels: [] })).toBe(
      "Not offered",
    );
    const form = {
      id: "f",
      slug: "s",
      path: "/f/s",
      is_open: true,
      blurb: null,
      questions: [],
      ask_referrer: false,
      updated_at: "",
    };
    expect(interestFormStatus({ offered: true, form, labels: [] })).toBe(
      "Open",
    );
    expect(
      interestFormStatus({
        offered: true,
        form: { ...form, is_open: false },
        labels: [],
      }),
    ).toBe("Closed");
  });

  it("counts the stages on the board", () => {
    const stage = (hidden: boolean) => ({ hidden }) as RushStage;
    expect(shownStageCount([stage(false), stage(true), stage(false)])).toBe(
      "2 stages",
    );
    expect(shownStageCount([stage(false)])).toBe("1 stage");
  });

  it("sorts the tags by name", () => {
    const tag = (label: string) => ({ id: label, label }) as RushTag;
    expect(
      sortedTags([tag("legacy"), tag("athlete")]).map((t) => t.label),
    ).toEqual(["athlete", "legacy"]);
  });

  it("writes a link in full and shows it without its scheme", () => {
    const url = interestFormUrl("https://app.example.com/", "/f/abc");
    expect(url).toBe("https://app.example.com/f/abc");
    expect(shownFormUrl(url)).toBe("app.example.com/f/abc");
  });
});

describe("questions", () => {
  it("sums a question up", () => {
    expect(questionSummary(question())).toBe("Short answer");
    expect(questionSummary(question({ required: true }))).toBe(
      "Short answer · Required",
    );
  });

  it("says why a question isn't saved yet", () => {
    expect(questionProblem(question())).toBeNull();
    expect(questionProblem(question({ title: " " }))).toBe(
      RECRUITMENT_WORDS.needsTitle,
    );
    expect(
      questionProblem(
        question({
          type: "multiple_choice",
          options: [{ id: "o", label: "" }],
        }),
      ),
    ).toBe(RECRUITMENT_WORDS.needsOption);
  });

  it("puts a question in its place, or at the end, or takes it out", () => {
    const list = [question(), question({ id: "q2", title: "Hometown" })];
    expect(
      questionsWith(list, question({ title: "Minor" })).map((q) => q.title),
    ).toEqual(["Minor", "Hometown"]);
    expect(questionsWith(list, question({ id: "q3" })).length).toBe(3);
    expect(questionsWithout(list, "q1").map((q) => q.id)).toEqual(["q2"]);
  });
});
